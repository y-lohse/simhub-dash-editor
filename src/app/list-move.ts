// Putting items at another place by the list: into another container, or onto another screen.
import { widgetLoop } from '../model/copy-items';
import { containerOf, itemsWithPaths, SCREEN, itemAtPath } from '../model/containers';
import { ITEM_ID, type DashboardPackage } from '../model/dashboard';
import { updateItem } from '../model/edit-dashboard';
import { itemsForFile } from '../model/edit-images';
import { moveItems, type ItemPlace } from '../model/edit-structure';
import { planMove } from '../model/move-items';
import { keptOnScreen, type DrawnItems } from './item-places';
import { sameScreen } from './shown-screen';

export type Moved =
  | { readonly refusal: string }
  | {
      /** The package itself when nothing changes. */
      readonly dashboardPackage: DashboardPackage;
      /** Where the moved items are now, in file order. */
      readonly paths: readonly string[];
      /** What did not go as asked; null when all did. */
      readonly notice: string | null;
    };

export const LOCKED_IN_CONTAINER = 'Locked items cannot be moved out of their container.';

/** Those of `paths` that may go into another container: the canvas's rule, a lock holds what moving would have to write. */
export function movableByLock(items: DrawnItems['items'], paths: readonly string[]): string[] {
  return paths.filter((path) =>
    planMove(items, [path], false).blocked.every(({ block }) => block.cause !== 'lock'),
  );
}

/**
 * The items at `paths` of the `source` screen, all in one container and in file order, at `place`,
 * which is on the `destination` screen. In another container they stay where they are on screen, and
 * those a lock holds in place stay behind.
 */
export function movedInList(
  dashboardPackage: DashboardPackage,
  source: DrawnItems,
  paths: readonly string[],
  destination: DrawnItems,
  place: ItemPlace,
): Moved {
  const from = source.screen;
  const holder = containerOf(paths[0] ?? SCREEN);
  const idAt = (items: DrawnItems['items'], path: string) =>
    path === SCREEN ? null : itemAtPath(items, path)?.[ITEM_ID];
  const changesContainer =
    !sameScreen(from, place) ||
    idAt(source.items, holder) !== idAt(destination.items, place.container);
  const moved = changesContainer ? movableByLock(source.items, paths) : paths;
  const locked = moved.length < paths.length ? LOCKED_IN_CONTAINER : null;
  if (moved.length === 0) return { dashboardPackage, paths: [], notice: locked };

  const originals = moved.flatMap((path) => itemAtPath(source.items, path) ?? []);
  if (from.fileName !== place.fileName) {
    const loop = widgetLoop(dashboardPackage, place.fileName, originals);
    if (loop !== null) {
      return {
        refusal: `A widget cannot contain itself, so “${loop}” cannot be moved into “${place.fileName}”.`,
      };
    }
  }

  let written = dashboardPackage;
  let notice: string | null = null;
  if (changesContainer) {
    const kept = keptOnScreen(source, moved, destination, place.container, 'moved');
    notice = kept.notice;
    // Another file needs the images the items name.
    const carried = itemsForFile(dashboardPackage, from.fileName, place.fileName, kept.items);
    written = moved.reduce((current, path, i) => {
      const item = carried.items[i];
      return item === undefined
        ? current
        : updateItem(current, from.fileName, from.screenIndex, path, () => item);
    }, carried.dashboardPackage);
  }
  const after = moveItems(written, from.fileName, from.screenIndex, moved, place);

  const ids = new Set(originals.map((item) => item[ITEM_ID]));
  const { main, widgets } = after;
  const file = [main, ...widgets].find(({ fileName }) => fileName === place.fileName);
  const items = file?.dashboard.Screens?.[place.screenIndex]?.Items ?? [];
  const notices = [locked, notice].filter((each) => each !== null);
  return {
    dashboardPackage: after,
    paths: itemsWithPaths(items, SCREEN)
      .filter(({ item }) => ids.has(item[ITEM_ID]))
      .map(({ path }) => path),
    notice: notices.length === 0 ? null : notices.join(' '),
  };
}
