import type { DashboardPackage } from '../model/dashboard';
import type { ItemSelection } from './item-selection';
import { itemAtPath } from './problem-item';
import type { ScreenRef } from './shown-screen';

export interface ScreenSelection {
  readonly screen: ScreenRef;
  readonly selection: ItemSelection;
}

/** `selected` with the items the package has at their places: itself with all, null with none. */
export function keptSelection(
  dashboardPackage: DashboardPackage,
  selected: ScreenSelection | null,
): ScreenSelection | null {
  if (selected === null) return null;
  const { screen, selection } = selected;
  const { main, widgets } = dashboardPackage;
  const file = [main, ...widgets].find(({ fileName }) => fileName === screen.fileName);
  const items = file?.dashboard.Screens?.[screen.screenIndex]?.Items ?? [];
  const paths = selection.paths.filter((path) => itemAtPath(items, path) !== undefined);
  if (paths.length === selection.paths.length) return selected;
  return paths.length === 0 ? null : { screen, selection: { paths } };
}
