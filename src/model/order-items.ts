// Bringing items forward and sending them back among the items of their container. File order is
// back to front.
import { childItems, childPath, containerOf, itemAtPath, SCREEN } from './containers';
import type { DashboardPackage, Item } from './dashboard';
import { moveItems } from './edit-structure';

const ORDERS = ['front', 'forward', 'backward', 'back'] as const;
export type Order = (typeof ORDERS)[number];

export function isOrder(action: unknown): action is Order {
  return ORDERS.some((order) => order === action);
}

/** Whether `orderItems` would change anything, for the items at `paths`, all in one container. */
export function canOrder(items: readonly Item[], paths: readonly string[], order: Order): boolean {
  if (paths.length === 0) return false;
  const indices = paths.map(indexOf);
  return order === 'front' || order === 'forward'
    ? Math.min(...indices) < siblings(items, containerOf(paths[0] ?? SCREEN)) - paths.length
    : Math.max(...indices) >= paths.length;
}

/**
 * The package with the items at `paths` of that screen, all in one container, reordered; they keep
 * their order among themselves. One step takes each past the next item that is not one of them.
 * The package itself when they are as far as they go.
 */
export function orderItems(
  dashboardPackage: DashboardPackage,
  { fileName, screenIndex }: { readonly fileName: string; readonly screenIndex: number },
  paths: readonly string[],
  order: Order,
): DashboardPackage {
  const { main, widgets } = dashboardPackage;
  const file = [main, ...widgets].find((candidate) => candidate.fileName === fileName);
  const items = file?.dashboard.Screens?.[screenIndex]?.Items ?? [];
  const container = containerOf(paths[0] ?? SCREEN);
  const count = siblings(items, container);
  const move = (current: DashboardPackage, moved: readonly string[], index: number) =>
    moveItems(current, fileName, screenIndex, moved, {
      fileName,
      screenIndex,
      container,
      index,
    });

  if (order === 'front') return move(dashboardPackage, paths, count);
  if (order === 'back') return move(dashboardPackage, paths, 0);

  const by = order === 'forward' ? 1 : -1;
  const taken = new Set(paths.map(indexOf));
  // The one furthest in that direction first, so that each step leaves the others' indices.
  return [...taken]
    .sort((a, b) => (b - a) * by)
    .reduce((current, index) => {
      const next = index + by;
      if (next < 0 || next >= count || taken.has(next)) return current;
      taken.delete(index);
      taken.add(next);
      // Before the item at the given index, which counts the moved one.
      return move(current, [childPath(container, index)], by === 1 ? index + 2 : index - 1);
    }, dashboardPackage);
}

function siblings(items: readonly Item[], container: string): number {
  if (container === SCREEN) return items.length;
  const holder = itemAtPath(items, container);
  return holder === undefined ? 0 : childItems(holder).length;
}

function indexOf(path: string): number {
  return Number(path.slice(path.lastIndexOf('.') + 1));
}
