// Aligning and distributing the selected items: docs/decisions/0022-aligning-items.md.
import { containerOf, isGroup, itemAtPath, SCREEN } from '../model/containers';
import { inFileOrder } from '../model/copy-items';
import type { DashboardPackage, Item } from '../model/dashboard';
import { updateItem } from '../model/edit-dashboard';
import type { Box, Sides, Size } from '../model/geometry';
import { groupPadding } from '../model/group-layout';
import { withSetting } from '../model/item-settings';
import { movedPosition, planMove, type Distance, type PositionKey } from '../model/move-items';
import { applyInverse, unionBox, type Matrix } from '../renderer/geometry';
import { itemShape } from '../renderer/item-box';
import { outlineCorners, type ItemOutline } from '../renderer/item-outlines';
import { itemLabel } from '../renderer/item-properties';
import { contentsMatrix } from '../renderer/kept-places';
import { blockedSentence } from './position-hint';
import type { ScreenRef } from './shown-screen';

export type Arrangement =
  'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom' | 'horizontally' | 'vertically';

export interface Arranging {
  /** The screen's items as written. */
  readonly items: readonly Item[];
  /** The same items as drawn now: computed in live mode. */
  readonly drawn: readonly Item[];
  readonly outlines: readonly ItemOutline[];
  readonly base: Size;
  /** The selected items, all in one container. */
  readonly paths: readonly string[];
  readonly live: boolean;
}

export interface ItemShift {
  readonly path: string;
  readonly distance: Distance;
}

/** What to move, none for items that are in place already; or why nothing can be. */
export type Arranged =
  | { readonly moves: readonly ItemShift[] }
  | {
      readonly refusal: string;
      /** The items whose lock is the reason. */
      readonly locked: readonly string[];
    };

const refuse = (refusal: string): Arranged => ({ refusal, locked: [] });

/** The upright box of a selected item in its container's coordinates. */
interface Measured {
  readonly path: string;
  readonly box: Box;
}

/** One direction: the written key it changes, and a box's start and length along it. */
interface Axis {
  readonly key: PositionKey;
  readonly start: (box: Box) => number;
  readonly length: (box: Box) => number;
}

const ACROSS: Axis = { key: 'Left', start: (box) => box.left, length: (box) => box.width };
const DOWN: Axis = { key: 'Top', start: (box) => box.top, length: (box) => box.height };

/** Where along a box an alignment measures: 0 its start, 0.5 its middle, 1 its end. */
const ALIGNMENTS = {
  left: { axis: ACROSS, at: 0 },
  centre: { axis: ACROSS, at: 0.5 },
  right: { axis: ACROSS, at: 1 },
  top: { axis: DOWN, at: 0 },
  middle: { axis: DOWN, at: 0.5 },
  bottom: { axis: DOWN, at: 1 },
} as const;

export function arrange(arranging: Arranging, arrangement: Arrangement): Arranged {
  const { items, outlines, paths } = arranging;
  const distributing = arrangement === 'horizontally' || arrangement === 'vertically';
  if (distributing && paths.length < 3) return refuse('Distributing needs three items.');
  const container = containerOf(paths[0] ?? SCREEN);
  const contents = contentsMatrix(outlines, items, container);
  if (contents === null) return refuse('The group is not drawn.');
  const measured = inFileOrder(paths).flatMap((path) => measure(outlines, contents, path));
  let axis: Axis;
  let shifts: [string, number][];
  if (distributing) {
    if (measured.length < 3) return refuse('Distributing needs three items that are drawn.');
    axis = arrangement === 'horizontally' ? ACROSS : DOWN;
    shifts = distributed(measured, axis);
  } else {
    const alignment = ALIGNMENTS[arrangement];
    axis = alignment.axis;
    const own = paths.length === 1;
    if (measured.length < (own ? 1 : 2)) {
      return refuse(own ? 'The item is not drawn.' : 'Aligning needs two items that are drawn.');
    }
    const to = own
      ? containerArea(arranging, container)
      : measured.reduce<Box | null>((all, { box }) => unionBox(all, box), null);
    if (to === null) return refuse('The group is not drawn.');
    shifts = aligned(measured, to, axis, alignment.at);
  }
  // Within half a pixel, an item is where it should be.
  const moving = shifts.filter(([, by]) => Math.round(by) !== 0);
  const blocked = blockedBy(arranging, moving, axis.key);
  if (blocked !== null) return blocked;
  return {
    moves: moving.map(([path, by]) => ({
      path,
      distance: axis.key === 'Left' ? { left: by, top: 0 } : { left: 0, top: by },
    })),
  };
}

/** The package with the moves written; a coordinate that does not change is not. */
export function withShifts(
  dashboardPackage: DashboardPackage,
  { fileName, screenIndex }: ScreenRef,
  { items, live }: Pick<Arranging, 'items' | 'live'>,
  moves: readonly ItemShift[],
): DashboardPackage {
  const movers = moves.flatMap(({ path, distance }) =>
    planMove(items, [path], live).movers.map((mover) => ({ mover, distance })),
  );
  return movers.reduce(
    (current, { mover, distance }) =>
      updateItem(current, fileName, screenIndex, mover.path, (item) => {
        const to = movedPosition(mover, distance);
        return withSetting(withSetting(item, 'Left', to.left), 'Top', to.top);
      }),
    dashboardPackage,
  );
}

/** Extra copies of a repeated layer do not count: they follow the original. */
function measure(outlines: readonly ItemOutline[], contents: Matrix, path: string): Measured[] {
  const outline = outlines.find((candidate) => !candidate.copy && candidate.path === path);
  if (outline === undefined) return [];
  const corners = outlineCorners(outline).map((corner) => applyInverse(contents, corner));
  const xs = corners.map(({ x }) => x);
  const ys = corners.map(({ y }) => y);
  const left = tidy(Math.min(...xs));
  const top = tidy(Math.min(...ys));
  const width = tidy(Math.max(...xs) - left);
  const height = tidy(Math.max(...ys) - top);
  return [{ path, box: { left, top, width, height } }];
}

/**
 * The screen, or the inside of the group the item is in, through layers: what both its border and
 * its padding leave free. Null when that group is not drawn.
 */
function containerArea(
  arranging: Pick<Arranging, 'drawn' | 'outlines' | 'base'>,
  container: string,
): Box | null {
  const { drawn, outlines, base } = arranging;
  if (container === SCREEN) return { left: 0, top: 0, ...base };
  const holder = itemAtPath(drawn, container);
  if (holder === undefined || !isGroup(holder)) {
    return containerArea(arranging, containerOf(container));
  }
  const outline = outlines.find((candidate) => !candidate.copy && candidate.path === container);
  if (outline === undefined) return null;
  const { width, height } = outline.box;
  const box = { left: 0, top: 0, width, height };
  const border = itemShape(box, holder.props, itemLabel(holder), []).widths;
  const padding = groupPadding(holder.props);
  const inset = (side: keyof Sides) => Math.max(border[side], padding[side]);
  return {
    left: inset('left'),
    top: inset('top'),
    width: width - inset('left') - inset('right'),
    height: height - inset('top') - inset('bottom'),
  };
}

/** How far each item goes along `axis` to meet the line `at` of `to`. */
function aligned(
  measured: readonly Measured[],
  to: Box,
  { start, length }: Axis,
  at: number,
): [string, number][] {
  const anchor = (box: Box) => start(box) + length(box) * at;
  // A whole pixel, the lower one from the middle, so that aligning again finds the same line.
  const line = Math.ceil(tidy(anchor(to)) - 0.5);
  return measured.map(({ path, box }) => [path, tidy(line - anchor(box))]);
}

/** How far each item between the two outer ones goes for equal gaps. */
function distributed(measured: readonly Measured[], { start, length }: Axis): [string, number][] {
  // Big overlaps lose the order that distributing gave, so the order below could change it again.
  if (spaced(measured, { start, length })) return [];
  const end = (box: Box) => start(box) + length(box);
  const centre = (box: Box) => start(box) + length(box) / 2;
  // Sorting is stable: ties stay in file order.
  const [first] = measured.toSorted(
    (a, b) => start(a.box) - start(b.box) || centre(a.box) - centre(b.box),
  );
  const last = measured
    .filter((each) => each !== first)
    .toSorted((a, b) => end(a.box) - end(b.box) || centre(a.box) - centre(b.box))
    .at(-1);
  if (first === undefined || last === undefined) return [];
  const between = measured
    .filter((each) => each !== first && each !== last)
    .toSorted((a, b) => centre(a.box) - centre(b.box) || start(a.box) - start(b.box));
  const gapAt = gaps(first, between, last, { start, length });
  let cursor = end(first.box);
  return between.map(({ path, box }, index) => {
    cursor += gapAt(index);
    const by = tidy(cursor - start(box));
    cursor += length(box);
    return [path, by];
  });
}

/** The equal gaps from `first` to `last`, by their place; the pixels left over widen the first. */
function gaps(
  first: Measured,
  between: readonly Measured[],
  last: Measured,
  { start, length }: Pick<Axis, 'start' | 'length'>,
): (index: number) => number {
  const count = between.length + 1;
  const free = tidy(
    between.reduce(
      (left, { box }) => left - length(box),
      start(last.box) - start(first.box) - length(first.box),
    ),
  );
  const gap = Math.floor(tidy(free / count));
  const wider = Math.floor(tidy(free - gap * count));
  return (index) => gap + (index < wider ? 1 : 0);
}

/**
 * Whether the items stand at equal gaps already, whatever the order between the ends. Distributing
 * items that overlap a lot can leave another one starting first or ending last, so any two may be
 * the ends.
 */
function spaced(measured: readonly Measured[], axis: Pick<Axis, 'start' | 'length'>): boolean {
  const { start, length } = axis;
  return measured.some((first) =>
    measured.some((last) => {
      // Distributing keeps where the ends start. From back to front, steps can be equal where the
      // gaps are not.
      if (first === last || start(last.box) < start(first.box)) return false;
      const between = measured.filter((each) => each !== first && each !== last);
      const gapAt = gaps(first, between, last, axis);
      const follows = (rest: readonly Measured[], cursor: number, index: number): boolean => {
        const from = cursor + gapAt(index);
        // As `arrange` counts an item as in place.
        const fits = (box: Box) => Math.round(tidy(from - start(box))) === 0;
        if (rest.length === 0) return fits(last.box);
        const tried = new Set<number>();
        return rest.some((next) => {
          // Items of one length that fit the same place are interchangeable.
          if (!fits(next.box) || tried.has(length(next.box))) return false;
          tried.add(length(next.box));
          return follows(
            rest.filter((each) => each !== next),
            from + length(next.box),
            index + 1,
          );
        });
      };
      return follows(between, start(first.box) + length(first.box), 0);
    }),
  );
}

function blockedBy(
  { items, live }: Arranging,
  moving: readonly [string, number][],
  key: PositionKey,
): Arranged | null {
  const blocked = moving.flatMap(([path]) =>
    planMove(items, [path], live).blocked.filter(({ block }) => block.keys.includes(key)),
  );
  const [first] = blocked;
  if (first === undefined) return null;
  const others = new Set(blocked.map(({ path }) => path)).size - 1;
  const reason = blockedSentence(first, live);
  const more = `${String(others)} more ${others === 1 ? 'item is' : 'items are'} blocked too.`;
  return {
    refusal: others === 0 ? reason : `${reason} ${more}`,
    locked: blocked.filter(({ block }) => block.cause === 'lock').map(({ path }) => path),
  };
}

/** Without the rounding errors of the matrices. */
function tidy(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}
