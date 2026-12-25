// What turning an item writes, and what keeps it from doing so: docs/decisions/0024-rotating-items.md.
import { itemAtPath } from './containers';
import type { DashboardPackage, Item } from './dashboard';
import { updateItem } from './edit-dashboard';
import { isLocked } from './item-lock';
import { settingState, withSetting } from './item-settings';
import { hasFormula } from './move-items';

/** With Shift, the resulting angle is a multiple of this. */
const STEP = 15;

export type RotateBlock = 'layer' | 'unsupported' | 'lock' | 'formula';

/**
 * Why the item at `path` of a screen with `items` cannot be turned; null when it can. A formula
 * counts in live mode only.
 */
export function whyNotRotatable(
  items: readonly Item[],
  path: string,
  live: boolean,
): RotateBlock | null {
  const item = itemAtPath(items, path);
  if (item === undefined) throw new Error('The rotation names a place the screen does not have');
  if (item.kind === 'Layer') return 'layer';
  if (item.kind === 'Opaque') return 'unsupported';
  if (isLocked(items, path)) return 'lock';
  return live && hasFormula(item, 'Rotation') ? 'formula' : null;
}

/** The angle the item is drawn at by what the file holds, in degrees. */
export function writtenRotation(item: Item): number {
  const state = settingState(item, 'Rotation');
  return state.state === 'set' && typeof state.value === 'number' ? state.value : 0;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

/** How far the pointer went around `centre`, clockwise (y points down), from -180 to 180. */
export function pointerTurn(centre: Point, from: Point, to: Point): number {
  const angle = ({ x, y }: Point) => (Math.atan2(y - centre.y, x - centre.x) * 180) / Math.PI;
  return halfTurns(angle(to) - angle(from));
}

/**
 * The `Rotation` of an item that had `from` and was turned `by` degrees: whole degrees from -180 to
 * 180, in steps of 15 with `inSteps`. Not turned, it keeps `from` exactly.
 */
export function turnedRotation(from: number, by: number, inSteps: boolean): number {
  if (Math.abs(by) < 0.5) return from;
  const step = inSteps ? STEP : 1;
  return halfTurns(Math.round((from + by) / step) * step);
}

function halfTurns(degrees: number): number {
  const turned = degrees % 360;
  if (turned > 180) return turned - 360;
  if (turned < -180) return turned + 360;
  // Never -0, which is not the 0 of the file.
  return turned === 0 ? 0 : turned;
}

/** The package with the item turned to `rotation`; `start` itself when it is there already. */
export function rotateItem(
  start: DashboardPackage,
  fileName: string,
  screenIndex: number,
  path: string,
  rotation: number,
): DashboardPackage {
  return updateItem(start, fileName, screenIndex, path, (item) =>
    rotation === writtenRotation(item) ? item : withSetting(item, 'Rotation', rotation),
  );
}
