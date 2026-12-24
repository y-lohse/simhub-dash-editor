import { containerOf, itemAtPath, itemsWithPaths, SCREEN } from '../model/containers';
import { ITEM_ID, type DashboardPackage, type ItemId } from '../model/dashboard';
import type { ItemSelection } from './item-selection';
import { sameScreen, type ScreenRef } from './shown-screen';

export interface ScreenSelection {
  readonly screen: ScreenRef;
  readonly selection: ItemSelection;
  /**
   * The ids of the selected items, in the order of the paths; null for a selection just made, until
   * its paths are read in the package it is first kept in.
   */
  readonly ids: readonly (ItemId | undefined)[] | null;
}

interface FoundItem {
  readonly screen: ScreenRef;
  readonly path: string;
  readonly id: ItemId | undefined;
}

/**
 * `selected` with the places its items have in the package, on another screen too: itself while
 * they are where they were, null when none is left. Of items that are no longer in one container,
 * only those in the container of the one chosen last stay.
 */
export function keptSelection(
  dashboardPackage: DashboardPackage,
  selected: ScreenSelection | null,
): ScreenSelection | null {
  if (selected === null) return null;
  const { screen, selection, ids } = selected;
  const { main, widgets } = dashboardPackage;
  const file = [main, ...widgets].find(({ fileName }) => fileName === screen.fileName);
  const items = file?.dashboard.Screens?.[screen.screenIndex]?.Items ?? [];
  const atPaths = selection.paths.flatMap((path, index): FoundItem[] => {
    const item = itemAtPath(items, path);
    if (item === undefined || (ids !== null && item[ITEM_ID] !== ids[index])) return [];
    return [{ screen, path, id: item[ITEM_ID] }];
  });
  if (atPaths.length === selection.paths.length) {
    return ids === null ? { screen, selection, ids: atPaths.map(({ id }) => id) } : selected;
  }
  const found = ids === null ? atPaths : findItems(dashboardPackage, ids);
  const last = found.at(-1);
  if (last === undefined) return null;
  const together = found.filter(
    (item) =>
      sameScreen(item.screen, last.screen) && containerOf(item.path) === containerOf(last.path),
  );
  return {
    screen: last.screen,
    selection: { paths: together.map(({ path }) => path) },
    ids: together.map(({ id }) => id),
  };
}

/** The items with these ids, in the order of the ids. */
function findItems(
  { main, widgets }: DashboardPackage,
  ids: readonly (ItemId | undefined)[],
): FoundItem[] {
  const byId = new Map<ItemId, FoundItem>();
  for (const { fileName, dashboard } of [main, ...widgets]) {
    for (const [screenIndex, { Items = [] }] of (dashboard.Screens ?? []).entries()) {
      for (const { item, path } of itemsWithPaths(Items, SCREEN)) {
        const id = item[ITEM_ID];
        if (id !== undefined) byId.set(id, { screen: { fileName, screenIndex }, path, id });
      }
    }
  }
  return ids.flatMap((id) => (id === undefined ? [] : (byId.get(id) ?? [])));
}
