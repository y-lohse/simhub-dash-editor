// How a drag that moves items is changed to snap them.
import type { Box } from '../model/geometry';
import type { Distance, MovePlan } from '../model/move-items';
import { applyMatrix, type Matrix, type Point } from '../renderer/geometry';
import { axisLocked, containerDistance } from './move-direction';
import {
  compareWays,
  linesOf,
  matches,
  nearest,
  nearestTarget,
  SAME_PLACE,
  type Axis,
  type SnapLine,
  type SnapTargets,
} from './snap';

/** What a drag that moves items snaps with, as it was when the drag started. */
export interface MoveSnap {
  /** The common outline of the moved items, in dashboard pixels. */
  readonly box: Box;
  readonly targets: SnapTargets;
}

export interface SnappedMove {
  /** In the container's coordinates, not yet whole pixels. */
  readonly distance: Distance;
  readonly lines: readonly SnapLine[];
}

const AXES: readonly Axis[] = ['x', 'y'];

/**
 * The move for a pointer `movement` on the dashboard, with `shift` keeping it to one axis. `reach`
 * is the snapping distance in dashboard pixels, null without snapping; `matrix` places the items'
 * container.
 */
export function snapMove(
  snap: MoveSnap | null,
  plan: MovePlan,
  matrix: Matrix,
  movement: Point,
  shift: boolean,
  reach: number | null,
): SnappedMove {
  const locked = axisLocked(movement, shift);
  const distance = containerDistance(matrix, locked);
  const { left: leftFixed, top: topFixed } = plan.fixed;
  if (snap === null || reach === null || (leftFixed && topFixed)) return { distance, lines: [] };
  // The axis of the screen Shift holds.
  const held: Axis | null = !shift
    ? null
    : Math.abs(movement.x) >= Math.abs(movement.y)
      ? 'y'
      : 'x';
  const axes = AXES.filter((axis) => axis !== held);
  const box = whole(snap.box, plan, matrix);
  const at = (by: Point) => ({ ...box, left: box.left + by.x, top: box.top + by.y });

  if (!leftFixed && !topFixed) {
    const by = { ...locked };
    const snapped = axes.filter((axis) => {
      const more = nearest(snap.targets[axis], linesOf(at(locked), axis), reach);
      if (more !== null) by[axis] += more;
      return more !== null;
    });
    return {
      distance: containerDistance(matrix, by),
      lines: snapped.flatMap((axis) => matches(snap.targets[axis], linesOf(at(by), axis), at(by))),
    };
  }

  // One value is blocked: the items slide along the container's other axis, which in a turned group
  // is oblique, so only one axis of the screen can be matched.
  const along = leftFixed ? { x: matrix.c, y: matrix.d } : { x: matrix.a, y: matrix.b };
  const free = leftFixed ? distance.top : distance.left;
  const slid = (length: number) => at({ x: along.x * length, y: along.y * length });
  let best: { axis: Axis; more: number; length: number; guide: boolean } | null = null;
  for (const axis of axes) {
    const part = along[axis];
    if (Math.abs(part) < SAME_PLACE) continue;
    const moving = linesOf(slid(free), axis);
    const found = nearestTarget(snap.targets[axis], moving, reach * Math.abs(part));
    if (found === null) continue;
    const more = found.by / part;
    const way = { axis, more, length: Math.abs(more), guide: found.guide };
    if (best === null || compareWays(way, best) < 0) best = way;
  }
  if (best === null) return { distance, lines: [] };
  const length = free + best.more;
  const result = slid(length);
  return {
    distance: leftFixed ? { left: 0, top: length } : { left: length, top: 0 },
    lines: matches(snap.targets[best.axis], linesOf(result, best.axis), result),
  };
}

/** The box as a move leaves it at no distance: a written position is rounded once it moves. */
function whole(box: Box, { movers: [first] }: MovePlan, matrix: Matrix): Box {
  if (first === undefined) return box;
  const offset = applyMatrix(
    { ...matrix, e: 0, f: 0 },
    { x: Math.round(first.left) - first.left, y: Math.round(first.top) - first.top },
  );
  return { ...box, left: box.left + offset.x, top: box.top + offset.y };
}
