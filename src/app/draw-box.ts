// The box of an item placed or drawn on the canvas, in whole pixels of its container.
import type { Size } from '../model/geometry';
import {
  applyInverse,
  transformedBounds,
  type Box,
  type Matrix,
  type Point,
} from '../renderer/geometry';
import { matches, nearest, SAME_PLACE, type SnapLine, type SnapTargets } from './snap';

/** A box of `size` centred on the dashboard point. */
export function clickedBox(size: Size, at: Point, matrix: Matrix): Box {
  const centre = applyInverse(matrix, at);
  return {
    left: Math.round(centre.x - size.width / 2),
    top: Math.round(centre.y - size.height / 2),
    ...size,
  };
}

interface DrawOptions {
  /** The same width and height: the larger of the two drawn. */
  readonly square: boolean;
  /** The snapping distance in dashboard pixels; null without snapping. */
  readonly reach: number | null;
  readonly targets: SnapTargets;
}

/**
 * The box between two dashboard points, at least 1 × 1, and the lines it is snapped to. In a
 * container turned by other than quarter turns nothing snaps: its sides are no such lines.
 */
export function drawnBox(
  matrix: Matrix,
  from: Point,
  to: Point,
  { square, reach, targets }: DrawOptions,
): { box: Box; lines: SnapLine[] } {
  const { a, b, c, d } = matrix;
  const zero = (value: number) => Math.abs(value) < SAME_PLACE;
  const snaps = reach !== null && ((zero(b) && zero(c)) || (zero(a) && zero(d)));
  const snapped = (point: Point): Point =>
    snaps
      ? {
          x: point.x + (nearest(targets.x, [point.x], reach) ?? 0),
          y: point.y + (nearest(targets.y, [point.y], reach) ?? 0),
        }
      : point;
  const whole = (point: Point): Point => {
    const local = applyInverse(matrix, snapped(point));
    return { x: Math.round(local.x), y: Math.round(local.y) };
  };
  const start = whole(from);
  const end = whole(to);
  let width = end.x - start.x;
  let height = end.y - start.y;
  if (square) {
    const side = Math.max(Math.abs(width), Math.abs(height));
    width = width < 0 ? -side : side;
    height = height < 0 ? -side : side;
  }
  const box = {
    left: Math.min(start.x, start.x + width),
    top: Math.min(start.y, start.y + height),
    width: Math.max(1, Math.abs(width)),
    height: Math.max(1, Math.abs(height)),
  };
  if (!snaps) return { box, lines: [] };

  const drawn = transformedBounds(box, matrix);
  const lines = (['x', 'y'] as const).flatMap((axis) => {
    const [first, length] = axis === 'x' ? [drawn.left, drawn.width] : [drawn.top, drawn.height];
    // Rounding to whole pixels leaves a side half a pixel from a line at most.
    const onLines = [first, first + length].flatMap((side) => {
      const by = nearest(targets[axis], [side], 0.5);
      return by === null ? [] : [side + by];
    });
    return matches(targets[axis], onLines, drawn);
  });
  return { box, lines };
}
