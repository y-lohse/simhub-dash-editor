import type { DashboardPackage } from '../model/dashboard';
import { itemAtPath } from './problem-item';
import type { ScreenRef } from './shown-screen';

interface ItemPlace {
  screen: ScreenRef;
  path: string;
}

/** `selection` while the package has an item at its place, else null. */
export function keptSelection<S extends ItemPlace>(
  dashboardPackage: DashboardPackage,
  selection: S | null,
): S | null {
  if (selection === null) return null;
  const { main, widgets } = dashboardPackage;
  const file = [main, ...widgets].find(({ fileName }) => fileName === selection.screen.fileName);
  const items = file?.dashboard.Screens?.[selection.screen.screenIndex]?.Items ?? [];
  return itemAtPath(items, selection.path) === undefined ? null : selection;
}
