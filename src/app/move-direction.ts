// From directions on the screen to the coordinates of the moved items' container.
import { isGroup } from '../model/containers';
import type { Item } from '../model/dashboard';
import type { Distance } from '../model/move-items';
import { applyInverse, IDENTITY, type Matrix, type Point } from '../renderer/geometry';
import type { ItemOutline } from '../renderer/item-outlines';
import { containerOf, SCREEN } from './item-selection';
import { itemAtPath } from './problem-item';

/**
 * The renderer's matrix of the closest group holding the item at `path`, whose turn the item's
 * coordinates share; layers do not turn theirs.
 */
export function containerMatrix(
  outlines: readonly ItemOutline[],
  items: readonly Item[],
  path: string,
): Matrix {
  const container = containerOf(path);
  if (container === SCREEN) return IDENTITY;
  const holder = itemAtPath(items, container);
  if (holder === undefined || !isGroup(holder)) {
    return containerMatrix(outlines, items, container);
  }
  const outline = outlines.find((candidate) => !candidate.copy && candidate.path === container);
  return outline?.matrix ?? IDENTITY;
}

/** A movement on the dashboard as one in the container's coordinates. */
export function containerDistance(container: Matrix, movement: Point): Distance {
  const local = applyInverse({ ...container, e: 0, f: 0 }, movement);
  return { left: local.x, top: local.y };
}

/** With `locked`, only the larger of the two directions on the screen. */
export function axisLocked({ x, y }: Point, locked: boolean): Point {
  if (!locked) return { x, y };
  return Math.abs(x) >= Math.abs(y) ? { x, y: 0 } : { x: 0, y };
}

const ARROWS = new Map<string, Point>([
  ['ArrowLeft', { x: -1, y: 0 }],
  ['ArrowRight', { x: 1, y: 0 }],
  ['ArrowUp', { x: 0, y: -1 }],
  ['ArrowDown', { x: 0, y: 1 }],
]);

/**
 * `length` pixels of Left or of Top, whichever points closest to where the arrow key points on the
 * screen; null for another key.
 */
export function arrowDistance(container: Matrix, key: string, length: number): Distance | null {
  const arrow = ARROWS.get(key);
  if (arrow === undefined) return null;
  // How far each of the two directions goes along the arrow: in a slanted group they are not square.
  const { a, b, c, d } = container;
  const left = (a * arrow.x + b * arrow.y) / Math.hypot(a, b);
  const top = (c * arrow.x + d * arrow.y) / Math.hypot(c, d);
  // At 45° both are as close: a sideways arrow then takes Left, another one Top.
  const sideways = arrow.x !== 0;
  const difference = Math.abs(left) - Math.abs(top);
  return difference > 1e-9 || (difference > -1e-9 && sideways)
    ? { left: Math.sign(left) * length, top: 0 }
    : { left: 0, top: Math.sign(top) * length };
}
