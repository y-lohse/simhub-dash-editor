// Edits that add, duplicate, delete and reorder the screens of a file:
// docs/format/simhub-item-model.md, "Changing the screens". Each gives the whole change, so it is
// one undo step.
import { freeName, simHubIdRenewal } from './copy-items';
import type { DashboardFile, DashboardPackage, Screen } from './dashboard';
import { updateFile } from './edit-dashboard';
import { asNewItem } from './item-identity';
import { newScreen } from './new-dashboard';
import { asNewScreen, screenIdentity } from './screen-identity';
import { withScreenMetadata } from './screen-metadata';
import type { KindChanged } from './screen-settings';
import { renumberWidgets, type Renumbered } from './widget-screen-numbers';

export interface ScreensChanged extends Renumbered {
  /** The screen added, or moved, or the one that took the deleted one's place. */
  readonly screenIndex: number;
}

/** A new, empty screen behind the file's last one. `screenId` is a new GUID. */
export function addScreen(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenId: string,
): ScreensChanged {
  const screens = screensOf(dashboardPackage, fileName);
  const added = asNewScreen(newScreen(numberedName(screens), screenId));
  return changed(dashboardPackage, fileName, [...screens, added], screens.length, (i) => i);
}

export function screenCopy(
  pkg: DashboardPackage,
  fileName: string,
  index: number,
  screenId: string,
) {
  const change = duplicateScreen(pkg, fileName, index, screenId);
  const identity = (current: DashboardPackage, i: number) =>
    screenIdentity(screensOf(current, fileName)[i], i);
  const pair = [
    identity(pkg, index),
    identity(change.dashboardPackage, change.screenIndex),
  ] as const;
  return { change, pair };
}

/** A copy of the screen right after it, with its own ids. `screenId` is a new GUID. */
export function duplicateScreen(
  dashboardPackage: DashboardPackage,
  fileName: string,
  index: number,
  screenId: string,
): ScreensChanged {
  const screens = screensOf(dashboardPackage, fileName);
  const original = screenAt(screens, index);
  const renew = simHubIdRenewal(dashboardPackage, fileName);
  const copy = asNewScreen({
    ...original,
    ScreenId: screenId,
    ...(original.Name === undefined || original.Name === ''
      ? {}
      : { Name: freeName(original.Name, names(screens)) }),
    ...(original.Items === undefined
      ? {}
      : { Items: original.Items.map((item) => asNewItem(renew(item))) }),
  });
  const next = screens.toSpliced(index + 1, 0, copy);
  return changed(dashboardPackage, fileName, next, index + 1, (i) => (i <= index ? i : i + 1));
}

/**
 * The file without the screen, and without the references of other screens to it as their
 * background or foreground layer. The last screen cannot be deleted.
 */
export function deleteScreen(
  dashboardPackage: DashboardPackage,
  fileName: string,
  index: number,
): ScreensChanged {
  const screens = screensOf(dashboardPackage, fileName);
  const { ScreenId } = screenAt(screens, index);
  if (screens.length === 1) throw new Error('The last screen of a file cannot be deleted');
  const rest = screens.toSpliced(index, 1);
  const gone = ScreenId !== undefined && !rest.some((screen) => screen.ScreenId === ScreenId);
  const next = gone ? rest.map((screen) => withoutLayer(screen, ScreenId)) : rest;
  const neighbour = Math.min(index, next.length - 1);
  return changed(dashboardPackage, fileName, next, neighbour, (i) =>
    i < index ? i : i > index ? i - 1 : neighbour,
  );
}

/** The screen at `from` put at `to`, its place afterwards. */
export function moveScreen(
  dashboardPackage: DashboardPackage,
  fileName: string,
  from: number,
  to: number,
): ScreensChanged {
  const screens = screensOf(dashboardPackage, fileName);
  const screen = screenAt(screens, from);
  screenAt(screens, to);
  if (from === to) return { dashboardPackage, screenIndex: from, byFormula: [] };
  const next = screens.toSpliced(from, 1).toSpliced(to, 0, screen);
  return changed(dashboardPackage, fileName, next, to, (i) => {
    if (i === from) return to;
    const without = i > from ? i - 1 : i;
    return without >= to ? without + 1 : without;
  });
}

function changed(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screens: Screen[],
  screenIndex: number,
  moved: (index: number) => number,
): ScreensChanged {
  const before = screensOf(dashboardPackage, fileName).length;
  const written = updateFile(dashboardPackage, fileName, (file) =>
    withScreenMetadata({ ...file, dashboard: { ...file.dashboard, Screens: screens } }),
  );
  const move = { fileName, before, after: screens.length, moved };
  return { ...renumberWidgets(written, move), screenIndex };
}

function withoutLayer(screen: Screen, id: string): Screen {
  const { BackgroundLayerScreenId: below, ForegroundLayerScreenId: above } = screen;
  if (below !== id && above !== id) return screen;
  const kept = { ...screen };
  if (below === id) delete kept.BackgroundLayerScreenId;
  if (above === id) delete kept.ForegroundLayerScreenId;
  return kept;
}

function screensOf({ main, widgets }: DashboardPackage, fileName: string): Screen[] {
  const file = [main, ...widgets].find(
    (candidate: DashboardFile) => candidate.fileName === fileName,
  );
  if (file === undefined) throw new Error(`There is no file ${fileName}`);
  return file.dashboard.Screens ?? [];
}

function screenAt(screens: readonly Screen[], index: number): Screen {
  const screen = screens[index];
  if (screen === undefined) throw new Error('The edit names a screen the file does not have');
  return screen;
}

/** "Screen" with the number the new screen's place gives it, or the next one that is free. */
function numberedName(screens: readonly Screen[]): string {
  const taken = names(screens);
  let number = screens.length + 1;
  while (taken.has(`Screen ${String(number)}`)) number += 1;
  return `Screen ${String(number)}`;
}

function names(screens: readonly Screen[]): Set<string> {
  return new Set(screens.flatMap((screen) => screen.Name ?? []));
}

export function screenLabel(name: string | undefined, index: number): string {
  return name === undefined || name === '' ? `Screen ${String(index + 1)}` : name;
}

/** The widgets whose formula gives a screen number that may now name another screen. */
export function formulaNotice({ dashboardPackage, byFormula }: ScreensChanged): string | null {
  if (byFormula.length === 0) return null;
  const { main, widgets } = dashboardPackage;
  const names = byFormula.map(({ name, fileName, screenIndex }) => {
    const file = [main, ...widgets].find((candidate) => candidate.fileName === fileName);
    const screen = screenLabel(file?.dashboard.Screens?.[screenIndex]?.Name, screenIndex);
    return `“${name === '' ? 'unnamed widget' : name}” (${fileName}, ${screen})`;
  });
  return `A formula gives the screen number of ${names.join(', ')}, so it could not follow the screens. Check the formula.`;
}

/** The screens that no longer use the screen whose kind changed; null when there are none. */
export function detachedNotice(
  { dashboardPackage, detached }: KindChanged,
  fileName: string,
  screenIndex: number,
): string | null {
  if (detached.length === 0) return null;
  const file = [dashboardPackage.main, ...dashboardPackage.widgets].find(
    (one) => one.fileName === fileName,
  );
  const name = (index: number) => screenLabel(file?.dashboard.Screens?.[index]?.Name, index);
  const users = detached.map(
    ({ screenIndex: user, layer }) => `${name(user)} (as its ${layer} screen)`,
  );
  return `“${name(screenIndex)}” is no longer used by ${users.join(', ')}.`;
}
