// Edits return a new package that shares every object they did not change:
// docs/decisions/0007-editing-the-open-dashboard.md.
import { childItems, isContainer, withChildItems } from './containers';
import type { Dashboard, DashboardFile, DashboardPackage, Item, Screen } from './dashboard';

/**
 * The package with the screen `screenIndex` of the file `fileName` replaced by what `update` makes
 * of it; the package itself when `update` returns the screen it was given.
 */
export function updateScreen(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  update: (screen: Screen) => Screen,
): DashboardPackage {
  return updateFile(dashboardPackage, fileName, (file) => {
    const dashboard = withScreen(file.dashboard, screenIndex, update);
    return dashboard === file.dashboard ? file : { ...file, dashboard };
  });
}

/** As `updateScreen`, for a whole file. */
export function updateFile(
  dashboardPackage: DashboardPackage,
  fileName: string,
  update: (file: DashboardFile) => DashboardFile,
): DashboardPackage {
  const { main, widgets } = dashboardPackage;
  if (main.fileName === fileName) {
    const updated = update(main);
    return updated === main ? dashboardPackage : { ...dashboardPackage, main: updated };
  }
  const index = widgets.findIndex((file) => file.fileName === fileName);
  const updated = updateAt(widgets, index, update);
  return updated === widgets ? dashboardPackage : { ...dashboardPackage, widgets: updated };
}

/**
 * The package with the item at `path` of that screen (file-order indices joined by `.`) replaced by
 * what `update` makes of it; the package itself when `update` returns the item it was given.
 */
export function updateItem(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  path: string,
  update: (item: Item) => Item,
): DashboardPackage {
  return updateScreen(dashboardPackage, fileName, screenIndex, (screen) =>
    updateScreenItem(screen, path, update),
  );
}

/** As `updateItem`, for one screen. */
export function updateScreenItem(
  screen: Screen,
  path: string,
  update: (item: Item) => Item,
): Screen {
  const items = screen.Items ?? [];
  const updated = updateItems(items, path.split('.').map(Number), update);
  return updated === items ? screen : { ...screen, Items: updated };
}

/** Changes nothing when the screen already shows that name; a missing name counts as empty. */
export function renameScreen(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  name: string,
): DashboardPackage {
  return updateScreen(dashboardPackage, fileName, screenIndex, (screen) =>
    (screen.Name ?? '') === name ? screen : { ...screen, Name: name },
  );
}

/** As `renameScreen`, for an item of any kind, also one the model does not understand. */
export function renameItem(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  path: string,
  name: string,
): DashboardPackage {
  return updateItem(dashboardPackage, fileName, screenIndex, path, (item) => {
    const current = item.props['Name'];
    return (typeof current === 'string' ? current : '') === name ? item : withName(item, name);
  });
}

function withScreen(
  dashboard: Dashboard,
  index: number,
  update: (screen: Screen) => Screen,
): Dashboard {
  const screens = dashboard.Screens ?? [];
  const updated = updateAt(screens, index, update);
  return updated === screens ? dashboard : { ...dashboard, Screens: updated };
}

function updateItems(
  items: Item[],
  [index = -1, ...rest]: number[],
  update: (item: Item) => Item,
): Item[] {
  return updateAt(items, index, (item) => {
    if (rest.length === 0) return update(item);
    if (!isContainer(item)) {
      throw new Error(`A ${item.kind} holds no items to edit`);
    }
    const children = childItems(item);
    const updated = updateItems(children, rest, update);
    return updated === children ? item : withChildItems(item, updated);
  });
}

function withName<I extends Item>(item: I, Name: string): I {
  return { ...item, props: { ...item.props, Name } };
}

/** `list` itself when `update` returns the element it was given. */
function updateAt<T>(list: T[], index: number, update: (element: T) => T): T[] {
  const element = list[index];
  if (element === undefined) throw new Error('The edit names a place the dashboard does not have');
  const updated = update(element);
  return updated === element ? list : list.with(index, updated);
}
