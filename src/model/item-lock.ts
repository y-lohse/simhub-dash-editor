// SimHub's padlock, `IsFreezed`: docs/format/simhub-item-model.md, "Locking".
import type { DashboardPackage, Item } from './dashboard';
import { updateItem } from './edit-dashboard';
import { withoutSetting, withSetting } from './item-settings';

/** Whether the item's own padlock is closed, whatever its containers'. */
export function hasOwnLock(item: Item): boolean {
  return item.props['IsFreezed'] === true;
}

/**
 * Whether the item at `path` (file-order indices joined by `.`) of the screen's `items` is locked,
 * itself or through a container.
 */
export function isLocked(items: readonly Item[], path: string): boolean {
  let level = items;
  for (const segment of path.split('.')) {
    const item = level[Number(segment)];
    if (item === undefined) return false;
    if (hasOwnLock(item)) return true;
    level = item.kind === 'Layer' || item.kind === 'GroupItem' ? (item.props.Childrens ?? []) : [];
  }
  return false;
}

/**
 * The package with the own padlock of each item at `paths` closed or opened; the package itself
 * when they all are already.
 */
export function setItemLocks(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  paths: readonly string[],
  locked: boolean,
): DashboardPackage {
  return paths.reduce(
    (current, path) =>
      updateItem(current, fileName, screenIndex, path, (item) => {
        if (locked) return withSetting(item, 'IsFreezed', true);
        // A value of the wrong type is not a lock, so there is nothing to open.
        return hasOwnLock(item) ? withoutSetting(item, 'IsFreezed') : item;
      }),
    dashboardPackage,
  );
}
