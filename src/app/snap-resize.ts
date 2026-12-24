// How a drag that resizes items is changed to snap the sides it drags.
import {
  resize,
  resizedFrame,
  unroundedResize,
  type Handle,
  type Modifiers,
  type Resize,
  type ResizePlan,
} from '../model/resize-items';
import {
  multiply,
  rotationAboutCentre,
  transformedBounds,
  type Box,
  type Matrix,
  type Point,
} from '../renderer/geometry';
import { matches, nearest, SAME_PLACE, type Axis, type SnapLine, type SnapTargets } from './snap';

/** What a drag that resizes items snaps with, as it was when the drag started. */
export interface ResizeSnap {
  readonly targets: SnapTargets;
  /** From the coordinates of the resized items' container to dashboard pixels. */
  readonly container: Matrix;
}

export interface SnappedResize {
  /** For `resize`: how far the handle goes, in the frame's coordinates. */
  readonly delta: Point;
  readonly lines: readonly SnapLine[];
}

/** A dragged side of the frame that is a vertical or horizontal line on the dashboard. */
interface Side {
  /** Along which of the frame's axes the handle moves it. */
  readonly component: 'x' | 'y';
  readonly axis: Axis;
  /** How far the side goes along `axis` for a `delta` of 1: 1 or -1. */
  readonly step: number;
  /** Whether it is the right or bottom one on the dashboard. */
  readonly far: boolean;
}

/** A side and the position it snaps to. */
interface Goal {
  readonly side: Side;
  readonly at: number;
}

/** Rounding to whole pixels moves a side this far at most from a target it can reach. */
const ROUNDING = 0.5 + SAME_PLACE;

/**
 * The resize for a handle the pointer has moved `pointer`, in the frame's coordinates. `reach` is
 * the snapping distance in dashboard pixels, null without snapping.
 */
export function snapResize(
  snap: ResizeSnap | null,
  plan: ResizePlan,
  handle: Handle,
  pointer: Point,
  modifiers: Modifiers,
  reach: number | null,
): SnappedResize {
  const rounded = { x: Math.round(pointer.x), y: Math.round(pointer.y) };
  const unsnapped = { delta: rounded, lines: [] };
  if (snap === null || reach === null) return unsnapped;
  const { targets, container } = snap;
  const { applied } = resize(plan, handle, rounded, modifiers);
  const proportional = applied.keepRatio || (plan.single && plan.targets[0]?.image === true);

  const outline = (result: Pick<Resize, 'items'>): Box => {
    const { box, rotation } = resizedFrame(plan, result);
    return transformedBounds(box, multiply(container, rotationAboutCentre(box, rotation)));
  };
  const position = (box: Box, { axis, far }: Side) => {
    const [start, length] = axis === 'x' ? [box.left, box.width] : [box.top, box.height];
    return far ? start + length : start;
  };
  const sidesAt = (delta: Point) => outline(resize(plan, handle, delta, modifiers));

  const sides = draggedSides(plan, handle, container);
  const free = outline(unroundedResize(plan, handle, pointer, applied));
  let goals = sides.flatMap((side) => {
    const from = position(free, side);
    const by = nearest(targets[side.axis], [from], reach);
    return by === null ? [] : [{ side, at: from + by }];
  });
  // One factor resizes a proportional frame: the nearest goal is the one it can have.
  if (proportional) {
    goals = goals
      .sort(
        (a, b) => Math.abs(a.at - position(free, a.side)) - Math.abs(b.at - position(free, b.side)),
      )
      .slice(0, 1);
  }

  // The delta that puts the goal's side on it, from `start`; null when no delta does.
  const solve = (start: Point, { side, at }: Goal): Point | null => {
    const { component, step } = side;
    let delta = { ...start, [component]: pointer[component] };
    delta[component] += (at - position(free, side)) * step;
    // Turned items among several do not follow the handle one to one.
    for (let attempt = 0; attempt < 8; attempt++) {
      const off = at - position(sidesAt(delta), side);
      if (Math.abs(off) <= ROUNDING) return delta;
      delta = { ...delta, [component]: delta[component] + off * step };
    }
    return null;
  };
  let delta: Point = proportional && goals.length > 0 ? { x: 0, y: 0 } : rounded;
  const solved: Goal[] = [];
  for (const goal of goals) {
    const next = solve(delta, goal);
    if (next === null) continue;
    delta = next;
    solved.push(goal);
  }
  if (solved.length === 0) return unsnapped;

  const result = sidesAt(delta);
  // Keeping the proportions, a short way for one side can be a long one for the other.
  if (proportional && sides.some((side) => jumps(side, result, free, reach))) return unsnapped;
  const lines = sides.flatMap((side) => {
    const now = position(result, side);
    const goal = solved.find((found) => found.side === side);
    if (goal === undefined && !proportional) return [];
    const at = goal !== undefined && Math.abs(goal.at - now) <= ROUNDING ? goal.at : now;
    // A turned item among several can leave a side that another one's factor has moved.
    if (goal !== undefined && at !== goal.at) return [];
    return matches(targets[side.axis], [at], result);
  });
  return { delta, lines };

  function jumps(side: Side, to: Box, from: Box, within: number): boolean {
    return Math.abs(position(to, side) - position(from, side)) > within + ROUNDING;
  }
}

/** None in a frame turned by other than quarter turns: its sides are no such lines. */
function draggedSides({ frame }: ResizePlan, handle: Handle, container: Matrix): Side[] {
  const { a, b, c, d } = multiply(container, rotationAboutCentre(frame.box, frame.rotation));
  const zero = (value: number) => Math.abs(value) < SAME_PLACE;
  if (!((zero(b) && zero(c)) || (zero(a) && zero(d)))) return [];
  const side = (component: 'x' | 'y', x: number, y: number): Side[] => {
    const outward = handle[component];
    if (outward === 0) return [];
    const axis: Axis = zero(x) ? 'y' : 'x';
    const step = Math.sign(zero(x) ? y : x);
    return [{ component, axis, step, far: outward * step > 0 }];
  };
  return [...side('x', a, b), ...side('y', c, d)];
}
