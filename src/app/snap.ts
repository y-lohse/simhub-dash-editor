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

export type SnapTargets = Readonly<Record<Axis, readonly SnapLine[]>>;

/** Below this, two positions are the same one, give or take rounding errors. */
export const SAME_PLACE = 1e-6;

/** The left, centre and right of the box, or its top, middle and bottom. */
export function linesOf({ left, top, width, height }: Box, axis: Axis): number[] {
  const [start, length] = axis === 'x' ? [left, width] : [top, height];
  return [start, start + length / 2, start + length];
}

/** The lines of one box, each as long as the box. */
function edges(box: Box, axis: Axis): SnapLine[] {
  const [from, length] = axis === 'x' ? [box.top, box.height] : [box.left, box.width];
  return linesOf(box, axis).map((at) => ({ axis, at, from, to: from + length }));
}

/** The edges and centres of the screen and of the boxes. */
export function targetsOf(screen: Size, boxes: readonly Box[]): SnapTargets {
  const all = [{ left: 0, top: 0, ...screen }, ...boxes];
  return {
    x: all.flatMap((box) => edges(box, 'x')),
    y: all.flatMap((box) => edges(box, 'y')),
  };
}

/**
 * How far to go for one of the `moving` positions to be on a target; null when none is within
 * `reach`. The nearest wins; at the same distance the target further left or up, and then the way
 * left or up.
 */
export function nearest(
  targets: readonly SnapLine[],
  moving: readonly number[],
  reach: number,
): number | null {
  let best: { by: number; at: number } | null = null;
  for (const { at } of targets) {
    for (const position of moving) {
      const by = at - position;
      const distance = Math.abs(by);
      if (distance > reach + SAME_PLACE) continue;
      const closer = best === null ? -1 : distance - Math.abs(best.by);
      if (
        best === null ||
        closer < -SAME_PLACE ||
        (closer <= SAME_PLACE &&
          (at < best.at - SAME_PLACE || (at <= best.at + SAME_PLACE && by < best.by)))
      ) {
        best = { by, at };
      }
    }
  }
  return best?.by ?? null;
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
