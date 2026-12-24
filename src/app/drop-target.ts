// Where a drag over the item list would put the items. The list is front to back, file order is back
// to front: above a row is in front of its item, a higher index.
import { childItems, containerOf, isContainer, itemAtPath, SCREEN } from '../model/containers';
import type { Item } from '../model/dashboard';

/** The row under the pointer. */
export interface OverRow {
  readonly path: string;
  /** How far down the row the pointer is, 0 to 1. */
  readonly fraction: number;
  /** Whether it is a container showing its items. */
  readonly open: boolean;
}

export interface DropTarget {
  /** As `ItemPlace` has them. */
  readonly container: string;
  readonly index: number;
  /** The row the line is drawn at, null for the end of the list. */
  readonly row: string | null;
  readonly edge: 'top' | 'bottom';
  /** How deep the dropped items will be, 1 for the screen's own. */
  readonly level: number;
}

const depth = (path: string) => path.split('.').length;
const indexOf = (path: string) => Number(path.slice(path.lastIndexOf('.') + 1));

/**
 * `over` is null below the last row: behind everything on the screen. `level` is the depth the
 * pointer points at sideways, which counts where several containers end at the same line.
 */
export function dropTarget(
  items: readonly Item[],
  over: OverRow | null,
  level: number,
): DropTarget {
  if (over === null) {
    return { container: SCREEN, index: 0, row: null, edge: 'bottom', level: 1 };
  }
  const { path, fraction, open } = over;
  const item = itemAtPath(items, path);
  if (item === undefined) throw new Error(`There is no item at ${path}`);
  const container = isContainer(item);
  if (fraction < (container ? 0.25 : 0.5)) {
    return {
      container: containerOf(path),
      index: indexOf(path) + 1,
      row: path,
      edge: 'top',
      level: depth(path),
    };
  }
  // Under an open container's own row is the front of what it holds.
  if (container && (open || fraction <= 0.75)) {
    return {
      container: path,
      index: childItems(item).length,
      row: path,
      edge: 'bottom',
      level: depth(path) + 1,
    };
  }
  let below = path;
  // The last row of a container: below it can also be below the container.
  while (depth(below) > Math.max(level, 1) && indexOf(below) === 0) below = containerOf(below);
  return {
    container: containerOf(below),
    index: indexOf(below),
    row: path,
    edge: 'bottom',
    level: depth(below),
  };
}
