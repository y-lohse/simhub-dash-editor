import { describe, expect, it } from 'vitest';
import type { DashboardFile, DashboardPackage } from '../model/dashboard';
import { renameScreen } from '../model/edit-dashboard';
import { deleteScreen, duplicateScreen, moveScreen } from '../model/edit-screens';
import { duplicateWidget, renameWidget } from '../model/edit-widgets';
import { writeDashboardFolder } from '../model/export-package';
import { asNewScreen, screenIdentity } from '../model/screen-identity';
import {
  copyGuides,
  guidesOf,
  newGuide,
  NO_GUIDES,
  screenIdentities,
  withGridGuides,
  withGuide,
  withoutGuides,
  type Guides,
} from './guides';
import { fromStored, toStored } from './stored-dashboard';
import { newTestState } from './test-state';

const MAIN = 'Test.djson';
const WIDGET = 'Widget.djson';

function file(fileName: string, ids: readonly (string | undefined)[]): DashboardFile {
  const Screens = ids.map((ScreenId, index) =>
    asNewScreen({
      Name: `${fileName} ${String(index)}`,
      ...(ScreenId === undefined ? {} : { ScreenId }),
      Items: [],
    }),
  );
  return { fileName, dashboard: { Screens }, metadata: null, images: null };
}

/** The main file and a widget, with a screen for each `ScreenId`. */
const opened = (
  main: readonly (string | undefined)[],
  widget: readonly (string | undefined)[] = [],
): DashboardPackage => ({
  folderName: 'Test',
  main: file(MAIN, main),
  widgets: [file(WIDGET, widget)],
  fonts: [],
  otherFiles: [],
});

const screens = ({ main, widgets }: DashboardPackage, fileName = MAIN) =>
  [main, ...widgets].find((found) => found.fileName === fileName)?.dashboard.Screens ?? [];
const identities = (dashboardPackage: DashboardPackage, fileName = MAIN) =>
  screens(dashboardPackage, fileName).map(screenIdentity);

/** One guide at a position of its own on each screen: 0, 1, 2… in the main file, then the widget. */
function guided(dashboardPackage: DashboardPackage): Guides {
  return [...identities(dashboardPackage), ...identities(dashboardPackage, WIDGET)].reduce(
    (guides, identity, index) => withGuide(guides, identity, newGuide('x', index)),
    NO_GUIDES,
  );
}

const positions = (guides: Guides, dashboardPackage: DashboardPackage, fileName = MAIN) =>
  identities(dashboardPackage, fileName).map((identity) =>
    guidesOf(guides, identity).map(({ at }) => at),
  );

/** As IndexedDB keeps it. */
function reloaded(dashboardPackage: DashboardPackage, guides: Guides) {
  const record = structuredClone(toStored(dashboardPackage, false, false, newTestState(), guides));
  const restored = fromStored(record);
  if (!restored.ok) throw new Error(restored.error);
  return restored;
}

describe('the guides of a screen', () => {
  const dashboard = opened(['a', 'b', 'c']);
  const guides = guided(dashboard);

  it('follow it when it is renamed or moved, and are there when it comes back', () => {
    const renamed = renameScreen(dashboard, MAIN, 0, 'Other');
    expect(positions(guides, renamed)).toEqual([[0], [1], [2]]);
    const moved = moveScreen(dashboard, MAIN, 0, 2).dashboardPackage;
    expect(positions(guides, moved)).toEqual([[1], [2], [0]]);
    const deleted = deleteScreen(dashboard, MAIN, 0).dashboardPackage;
    expect(positions(guides, deleted)).toEqual([[1], [2]]);
  });

  it('are copied with it, and then its copy has its own', () => {
    const { dashboardPackage, screenIndex } = duplicateScreen(dashboard, MAIN, 1, 'new');
    const [, original = '', copy = ''] = identities(dashboardPackage);
    expect(screenIndex).toBe(2);
    const copied = copyGuides([[original, copy]])(guides);
    expect(positions(copied, dashboardPackage)).toEqual([[0], [1], [1], [2]]);
    const [own] = guidesOf(copied, copy);
    if (own === undefined) throw new Error('No copy');
    const changed = withGuide(copied, copy, { ...own, at: 9 });
    expect(positions(changed, dashboardPackage)).toEqual([[0], [1], [9], [2]]);
    // React may apply one edit twice.
    const edit = copyGuides([[original, copy]]);
    expect(edit(guides)).toEqual(edit(guides));
    // A screen without guides gives none.
    expect(copyGuides([[original, copy]])(NO_GUIDES)).toBe(NO_GUIDES);
  });
});

describe('the guides of a widget', () => {
  // Its ScreenIds are those of the main file.
  const dashboard = opened(['a', 'b'], ['a', 'b']);
  const guides = guided(dashboard);

  it('stay when the file is renamed, also after a reload', () => {
    const { dashboardPackage: renamed } = renameWidget(dashboard, WIDGET, 'Clock');
    expect(positions(guides, renamed, 'Clock.djson')).toEqual([[2], [3]]);
    const { dashboardPackage, guides: loaded } = reloaded(renamed, guides);
    expect(positions(loaded, dashboardPackage, 'Clock.djson')).toEqual([[2], [3]]);
    expect(positions(loaded, dashboardPackage)).toEqual([[0], [1]]);
  });

  it('are not a duplicate’s until they are copied', () => {
    const copy = duplicateWidget(dashboard, WIDGET);
    const originals = screenIdentities(copy.dashboardPackage, WIDGET);
    const copies = screenIdentities(copy.dashboardPackage, copy.fileName);
    expect(positions(guides, copy.dashboardPackage, copy.fileName)).toEqual([[], []]);
    const copied = copyGuides(originals.map((from, i) => [from, copies[i] ?? '']))(guides);
    expect(positions(copied, copy.dashboardPackage, copy.fileName)).toEqual([[2], [3]]);
    expect(positions(copied, copy.dashboardPackage, WIDGET)).toEqual([[2], [3]]);
  });
});

describe('the guides of a grid', () => {
  const own = [newGuide('x', 10), newGuide('y', 20)];
  const guides: Guides = { a: own, b: [newGuide('x', 5)] };
  const places = (of: Guides, screen: string) =>
    guidesOf(of, screen).map(({ axis, at }) => `${axis} ${String(at)}`);

  it('replace those of the screen, or are added where none is at the same place', () => {
    const grid = [newGuide('x', 10), newGuide('x', 20)];
    const replaced = withGridGuides(guides, 'a', grid, true);
    expect(places(replaced, 'a')).toEqual(['x 10', 'x 20']);
    expect(replaced['b']).toBe(guides['b']);
    const added = withGridGuides(guides, 'a', grid, false);
    expect(places(added, 'a')).toEqual(['x 10', 'y 20', 'x 20']);
    expect(added['b']).toBe(guides['b']);
  });

  it('change nothing when the places stay the same', () => {
    const same = [newGuide('y', 20), newGuide('x', 10)];
    expect(withGridGuides(guides, 'a', same, true)).toBe(guides);
    expect(withGridGuides(guides, 'a', [newGuide('x', 10)], false)).toBe(guides);
  });

  it('can all be removed from a screen', () => {
    const removed = withoutGuides(guides, 'a');
    expect(places(removed, 'a')).toEqual([]);
    expect(removed['b']).toBe(guides['b']);
    expect(withoutGuides(removed, 'a')).toBe(removed);
  });
});

describe('saved guides', () => {
  it('are loaded with their axis and position', () => {
    const dashboard = opened(['a']);
    const [screen = ''] = identities(dashboard);
    const both = withGuide(
      withGuide(NO_GUIDES, screen, newGuide('x', -12)),
      screen,
      newGuide('y', 300),
    );
    const { dashboardPackage, guides } = reloaded(dashboard, both);
    const [again = ''] = identities(dashboardPackage);
    expect(guidesOf(guides, again)).toMatchObject([
      { axis: 'x', at: -12 },
      { axis: 'y', at: 300 },
    ]);
    const ids = guidesOf(guides, again).map(({ id }) => id);
    expect(new Set(ids).size).toBe(2);
  });

  it('name the screen by its ScreenId', () => {
    const dashboard = opened(['a', 'b']);
    const stored = toStored(dashboard, false, false, newTestState(), guided(dashboard));
    expect(stored.guides).toMatchObject([
      { fileName: MAIN, screen: 'a' },
      { fileName: MAIN, screen: 'b' },
    ]);
  });

  it('keep apart screens with a missing or repeated ScreenId, and those of a widget', () => {
    const dashboard = opened(['a', undefined, 'b', 'b', undefined], ['a', 'b']);
    const { dashboardPackage, guides } = reloaded(dashboard, guided(dashboard));
    expect(positions(guides, dashboardPackage)).toEqual([[0], [1], [2], [3], [4]]);
    expect(positions(guides, dashboardPackage, WIDGET)).toEqual([[5], [6]]);
  });

  it('are none in a record from before there were guides', () => {
    const dashboard = opened(['a']);
    const old = structuredClone(
      toStored(dashboard, false, false, newTestState(), guided(dashboard)),
    );
    Reflect.deleteProperty(old, 'guides');
    const restored = fromStored(old);
    expect(restored.ok && restored.guides).toEqual({});
  });

  it('are not in the files, nor make them differ', () => {
    const dashboard = opened(['a', undefined], ['a']);
    const files = writeDashboardFolder(dashboard);
    const { files: saved } = toStored(dashboard, false, false, newTestState(), guided(dashboard));
    expect(saved).toEqual(files);
    const restored = reloaded(dashboard, guided(dashboard));
    expect(writeDashboardFolder(restored.dashboardPackage)).toEqual(files);
  });
});
