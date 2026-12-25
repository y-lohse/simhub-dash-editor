// Which lines a drag snaps to, and the lines to show: docs/decisions/0016-snapping.md.
import type { Box, Size } from '../model/geometry';

/** The snapping distance, in CSS pixels at every zoom. */
export const SNAP_DISTANCE = 6;

export type Axis = 'x' | 'y';

/** The snapping distance in dashboard pixels for a drag at zoom `scale`; null without snapping. */
export function snapReach(
  snapping: boolean,
  { metaKey, ctrlKey }: { readonly metaKey: boolean; readonly ctrlKey: boolean },
  scale: number,
): number | null {
  // Cmd/Ctrl switches it off for as long as it is held.
  return !snapping || metaKey || ctrlKey ? null : SNAP_DISTANCE / scale;
}

/**
 * A line in dashboard pixels: for `x` a vertical one at x = `at`, spanning y from `from` to `to`;
 * for `y` the other way round.
 */
export interface SnapLine {
  readonly axis: Axis;
  readonly at: number;
  readonly from: number;
  readonly to: number;
}

export interface SnapTarget extends SnapLine {
  /** Whether the user placed it: it then wins at the same distance. */
  readonly guide: boolean;
}

export type SnapTargets = Readonly<Record<Axis, readonly SnapTarget[]>>;

/** Below this, two positions are the same one, give or take rounding errors. */
export const SAME_PLACE = 1e-6;

/** The left, centre and right of the box, or its top, middle and bottom. */
export function linesOf({ left, top, width, height }: Box, axis: Axis): number[] {
  const [start, length] = axis === 'x' ? [left, width] : [top, height];
  return [start, start + length / 2, start + length];
}

/** The lines of one box, each as long as the box. */
function edges(box: Box, axis: Axis): SnapTarget[] {
  const [from, length] = axis === 'x' ? [box.top, box.height] : [box.left, box.width];
  return linesOf(box, axis).map((at) => ({ axis, at, from, to: from + length, guide: false }));
}

/** The guides, and the edges and centres of the screen and of the boxes. */
export function targetsOf(
  screen: Size,
  boxes: readonly Box[],
  guides: readonly Pick<SnapLine, 'axis' | 'at'>[] = [],
): SnapTargets {
  const all = [{ left: 0, top: 0, ...screen }, ...boxes];
  const targets = (axis: Axis) => [
    ...all.flatMap((box) => edges(box, axis)),
    ...guides
      .filter((guide) => guide.axis === axis)
      // Drawn along its whole length already: a line shown for it adds none.
      .map(({ at }) => ({ axis, at, from: Infinity, to: -Infinity, guide: true })),
  ];
  return { x: targets('x'), y: targets('y') };
}

/** A way to a target. */
export interface Nearest {
  /** How far to go for the moving position to be on it. */
  readonly by: number;
  readonly at: number;
  readonly guide: boolean;
}

/** Which of two ways is taken: the shorter one; one to a guide when both are as long. */
export function compareWays(
  a: { readonly length: number; readonly guide: boolean },
  b: { readonly length: number; readonly guide: boolean },
): number {
  const longer = a.length - b.length;
  return Math.abs(longer) > SAME_PLACE ? longer : Number(b.guide) - Number(a.guide);
}

/**
 * The way for one of the `moving` positions to be on a target; null when none is within `reach`.
 * The nearest wins; at the same distance a guide, then the target further left or up, and then the
 * way left or up.
 */
export function nearestTarget(
  targets: readonly SnapTarget[],
  moving: readonly number[],
  reach: number,
): Nearest | null {
  let best: Nearest | null = null;
  for (const { at, guide } of targets) {
    for (const position of moving) {
      const by = at - position;
      const length = Math.abs(by);
      if (length > reach + SAME_PLACE) continue;
      const order =
        best === null
          ? -1
          : compareWays({ length, guide }, { length: Math.abs(best.by), guide: best.guide });
      if (
        best === null ||
        order < 0 ||
        (order === 0 && (at < best.at - SAME_PLACE || (at <= best.at + SAME_PLACE && by < best.by)))
      ) {
        best = { by, at, guide };
      }
    }
  }
  return best;
}

/** How far `nearestTarget` goes. */
export function nearest(
  targets: readonly SnapTarget[],
  moving: readonly number[],
  reach: number,
): number | null {
  return nearestTarget(targets, moving, reach)?.by ?? null;
}

/**
 * The lines to show for the `moving` positions of `box` that are on a target: each spans the box and
 * the targets it matches.
 */
export function matches(
  targets: readonly SnapLine[],
  moving: readonly number[],
  box: Box,
): SnapLine[] {
  return [...new Set(moving)].flatMap((position) => {
    const found = targets.filter(({ at }) => Math.abs(at - position) < SAME_PLACE);
    const [first] = found;
    if (first === undefined) return [];
    const { axis, at } = first;
    const [start, length] = axis === 'x' ? [box.top, box.height] : [box.left, box.width];
    const from = Math.min(start, ...found.map((line) => line.from));
    const to = Math.max(start + length, ...found.map((line) => line.to));
    return [{ axis, at, from, to }];
  });
}
