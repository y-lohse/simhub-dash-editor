import { strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { ITEM_ID, SCREEN_IDENTITY, type DashboardPackage, type Screen } from './dashboard';
import { readDashboardFolder } from './dashboard-files';
import { addScreen, deleteScreen, duplicateScreen, moveScreen } from './edit-screens';
import { writeDashboardFolder } from './export-package';
import { newDashboard } from './new-dashboard';
import { parseDashboardFiles } from './parse-package';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';
const NEW_ID = '11111111-2222-4333-8444-555555555555';

const widget = (Name: string, FileName: string, InitialScreenIndex?: number, bound = false) => ({
  $type: `${MODELS}.WidgetItem, SimHub.Plugins`,
  Name,
  FileName,
  ...(InitialScreenIndex === undefined ? {} : { InitialScreenIndex }),
  ...(bound ? { Bindings: { InitialScreenIndex: { Mode: 2, Formula: { Expression: '1' } } } } : {}),
});

const layer = (...Childrens: object[]) => ({
  $type: `${MODELS}.Layer, SimHub.Plugins`,
  Childrens,
});

const unknownContainer = (...Childrens: object[]) => ({
  $type: `${MODELS}.FancyContainer, SimHub.Plugins`,
  Childrens,
});

function read(files: Record<string, object>): DashboardPackage {
  const folder = readDashboardFolder(
    Object.entries(files).map(([name, json]) => ({
      path: `Dash/${name}`,
      bytes: new TextEncoder().encode(JSON.stringify(json)),
    })),
  );
  if (!folder.ok) throw new Error(folder.error.message);
  const parsed = parseDashboardFiles(folder.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.dashboardPackage;
}

const metadata = {
  ScreenCount: 3,
  InGameScreensIndexs: [1],
  IdleScreensIndexs: [0],
  MainPreviewIndex: 1,
  PitScreensIndexs: [],
};

/** Screens "Idle", "Race" (with the layers) and "Back"; the widgets show `Inner.djson`. */
const dashboard = (...items: object[]) =>
  read({
    'Dash.djson': {
      Screens: [
        { Name: 'Idle', ScreenId: 'a', IdleScreen: true, Items: items },
        {
          Name: 'Race',
          ScreenId: 'b',
          InGameScreen: true,
          BackgroundLayerScreenId: 'c',
          ForegroundLayerScreenId: 'c',
          Items: [],
        },
        { Name: 'Back', ScreenId: 'c', IsBackgroundLayer: true },
      ],
      Metadata: metadata,
    },
    'Dash.djson.metadata': metadata,
    'Inner.djson': {
      Screens: [{ Name: 'One' }, { Name: 'Two' }, { Name: 'Three' }],
      Metadata: { ScreenCount: 3 },
    },
  });

const screensOf = (dashboardPackage: DashboardPackage, fileName = 'Dash.djson'): Screen[] =>
  [dashboardPackage.main, ...dashboardPackage.widgets].find((file) => file.fileName === fileName)
    ?.dashboard.Screens ?? [];
const names = (dashboardPackage: DashboardPackage, fileName?: string) =>
  screensOf(dashboardPackage, fileName).map((screen) => screen.Name);

/** The written screen numbers of the widgets of the main file's first screen, by name. */
function numbers(dashboardPackage: DashboardPackage): Record<string, unknown> {
  const found: Record<string, unknown> = {};
  const walk = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return;
    if ('FileName' in value && 'Name' in value) {
      found[String(value.Name)] = Reflect.get(value, 'InitialScreenIndex');
    }
    Object.values(value).forEach(walk);
  };
  walk(screensOf(dashboardPackage).find((screen) => screen.Name === 'Idle')?.Items);
  return found;
}

function reread(dashboardPackage: DashboardPackage) {
  const folder = readDashboardFolder(
    writeDashboardFolder(dashboardPackage).map((file) => ({
      path: `${dashboardPackage.folderName}/${file.path}`,
      bytes: file.bytes,
    })),
  );
  if (!folder.ok) throw new Error(folder.error.message);
  const parsed = parseDashboardFiles(folder.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return { ...parsed, warnings: [...folder.warnings, ...parsed.warnings] };
}

describe('addScreen', () => {
  it('adds a screen with a free name, its own ScreenId and the values of a new one', () => {
    const start = newDashboard({
      name: 'Dash',
      width: 800,
      height: 480,
      dashboardId: 'd',
      screenId: 'first',
    });
    const { dashboardPackage, screenIndex } = addScreen(start, 'Dash.djson', NEW_ID);

    expect(screenIndex).toBe(1);
    const [first, added] = screensOf(dashboardPackage);
    expect(first).toBe(screensOf(start)[0]);
    expect(added).toMatchObject({
      Name: 'Screen 2',
      ScreenId: NEW_ID,
      InGameScreen: true,
      IdleScreen: true,
      PitScreen: true,
      AllowOverlays: true,
      IsOverlayLayer: false,
      IsBackgroundLayer: false,
      IsForegroundLayer: false,
      ScreenEnabledExpression: { Expression: '' },
      Items: [],
    });
    expect(added?.[SCREEN_IDENTITY]).not.toBe(first?.[SCREEN_IDENTITY]);
    const written = {
      ScreenCount: 2,
      InGameScreensIndexs: [0, 1],
      IdleScreensIndexs: [0, 1],
      PitScreensIndexs: [0, 1],
      MainPreviewIndex: 0,
    };
    expect(dashboardPackage.main.metadata).toMatchObject(written);
    expect(dashboardPackage.main.dashboard.Metadata).toMatchObject(written);
    expect(reread(dashboardPackage).warnings).toEqual([]);
    expect(names(reread(dashboardPackage).dashboardPackage)).toEqual(['Main', 'Screen 2']);
  });

  it('does not take a name in use, and works for a widget file without adding metadata keys', () => {
    const once = addScreen(dashboard(), 'Inner.djson', NEW_ID).dashboardPackage;
    const twice = addScreen(
      deleteScreen(once, 'Inner.djson', 0).dashboardPackage,
      'Inner.djson',
      NEW_ID,
    ).dashboardPackage;

    expect(names(twice, 'Inner.djson')).toEqual(['Two', 'Three', 'Screen 4', 'Screen 5']);
    expect(twice.widgets[0]?.dashboard.Metadata).toEqual({ ScreenCount: 4 });
    expect(twice.widgets[0]?.metadata).toBeNull();
    expect(twice.main).toBe(once.main);
  });
});

describe('duplicateScreen', () => {
  it('puts a copy with new ids right after the original, keeping its layers', () => {
    const start = dashboard(
      { ...layer({ ...widget('a', 'Other.djson'), Sid: 4 }), Name: 'box' },
      { ...widget('b', 'Other.djson'), WidgetUniqueInstanceId: NEW_ID },
    );
    const race = duplicateScreen(start, 'Dash.djson', 1, NEW_ID).dashboardPackage;
    expect(names(race)).toEqual(['Idle', 'Race', 'Race 2', 'Back']);
    expect(screensOf(race)[2]).toMatchObject({
      ScreenId: NEW_ID,
      BackgroundLayerScreenId: 'c',
      ForegroundLayerScreenId: 'c',
      InGameScreen: true,
    });
    expect(race.main.metadata).toMatchObject({
      ScreenCount: 4,
      InGameScreensIndexs: [1, 2],
      IdleScreensIndexs: [0],
      PitScreensIndexs: [],
      MainPreviewIndex: 1,
    });

    const idle = duplicateScreen(start, 'Dash.djson', 0, NEW_ID).dashboardPackage;
    const [original, copy] = screensOf(idle);
    const ids = (screen: Screen | undefined) => screen?.Items?.map((item) => item[ITEM_ID]);
    expect(ids(original)).toEqual(ids(screensOf(start)[0]));
    expect(ids(copy)?.some((id) => ids(original)?.includes(id))).toBe(false);
    const [box, shown] = copy?.Items ?? [];
    expect(box?.kind === 'Layer' && box.props.Childrens?.[0]?.props).toMatchObject({
      Name: 'a',
      Sid: 5,
    });
    expect(shown?.props).not.toMatchObject({ WidgetUniqueInstanceId: NEW_ID });
    expect(shown?.props).toMatchObject({ Name: 'b' });
    expect(reread(idle).warnings.filter((warning) => warning.includes('Screen'))).toEqual([]);
  });
});

describe('deleteScreen', () => {
  it('removes the screen and the references to it as a layer', () => {
    const start = dashboard();
    const { dashboardPackage, screenIndex } = deleteScreen(start, 'Dash.djson', 2);

    expect(names(dashboardPackage)).toEqual(['Idle', 'Race']);
    expect(screenIndex).toBe(1);
    expect(screensOf(dashboardPackage)[1]).not.toHaveProperty('BackgroundLayerScreenId');
    expect(screensOf(dashboardPackage)[1]).not.toHaveProperty('ForegroundLayerScreenId');
    expect(screensOf(dashboardPackage)[1]?.[SCREEN_IDENTITY]).toBe(
      screensOf(start)[1]?.[SCREEN_IDENTITY],
    );
    expect(dashboardPackage.main.metadata).toMatchObject({ ScreenCount: 2 });
  });

  it('refuses the last screen', () => {
    const one = newDashboard({
      name: 'Dash',
      width: 8,
      height: 8,
      dashboardId: 'd',
      screenId: 's',
    });
    expect(() => deleteScreen(one, 'Dash.djson', 0)).toThrow('last screen');
  });
});

describe('the screen numbers of widgets', () => {
  const start = () =>
    dashboard(
      widget('unwritten', 'Inner.djson'),
      widget('second', 'inner.DJSON', 1),
      layer(widget('in layer', 'Inner.djson', 2)),
      unknownContainer(layer(widget('in unknown', 'INNER.djson', 2))),
      widget('past the end', 'Inner.djson', 9),
      widget('other file', 'Other.djson', 1),
    );

  it('follow their screens through a reorder', () => {
    const { dashboardPackage } = moveScreen(start(), 'Inner.djson', 2, 0);

    expect(names(dashboardPackage, 'Inner.djson')).toEqual(['Three', 'One', 'Two']);
    expect(numbers(dashboardPackage)).toEqual({
      unwritten: 1,
      second: 2,
      'in layer': 0,
      'in unknown': 0,
      // It showed the last screen, "Three".
      'past the end': 0,
      'other file': 1,
    });
    expect(numbers(moveScreen(dashboardPackage, 'Inner.djson', 0, 2).dashboardPackage)).toEqual({
      ...numbers(start()),
      unwritten: 0,
      'past the end': 2,
    });
  });

  it('show the screen that takes the place of a deleted one', () => {
    const middle = deleteScreen(start(), 'Inner.djson', 1).dashboardPackage;
    expect(numbers(middle)).toMatchObject({
      unwritten: undefined,
      second: 1,
      'in layer': 1,
      'in unknown': 1,
      'past the end': 9,
    });
    const last = deleteScreen(start(), 'Inner.djson', 2).dashboardPackage;
    expect(numbers(last)).toMatchObject({ second: 1, 'in layer': 1, 'past the end': 9 });
  });

  it('follow a duplicate, and keep showing their screen when one is added', () => {
    const copied = duplicateScreen(start(), 'Inner.djson', 0, NEW_ID).dashboardPackage;
    expect(numbers(copied)).toMatchObject({ unwritten: undefined, second: 2, 'in layer': 3 });
    const added = addScreen(start(), 'Inner.djson', NEW_ID).dashboardPackage;
    expect(numbers(added)).toMatchObject({ second: 1, 'in layer': 2, 'past the end': 2 });
  });

  it('are listed when a formula gives them and the screens change places', () => {
    const bound = dashboard(widget('bound', 'Inner.djson', 0, true));
    expect(moveScreen(bound, 'Inner.djson', 0, 1).byFormula).toEqual([
      { name: 'bound', fileName: 'Dash.djson', screenIndex: 0 },
    ]);
    expect(deleteScreen(bound, 'Inner.djson', 2).byFormula).toHaveLength(1);
    expect(addScreen(bound, 'Inner.djson', NEW_ID).byFormula).toEqual([]);
    expect(moveScreen(bound, 'Dash.djson', 0, 1).byFormula).toEqual([]);
    // Their written number follows too: static mode draws it.
    expect(numbers(moveScreen(bound, 'Inner.djson', 0, 1).dashboardPackage)).toEqual({ bound: 1 });
  });

  it('leave the files that show nothing changed as they are', () => {
    const before = dashboard();
    const after = moveScreen(before, 'Inner.djson', 0, 1).dashboardPackage;
    expect(after.main).toBe(before.main);
    const bytes = writeDashboardFolder(before).map((file) => strFromU8(file.bytes));
    expect(writeDashboardFolder(moveScreen(before, 'Inner.djson', 1, 1).dashboardPackage)).toEqual(
      writeDashboardFolder(before),
    );
    expect(bytes).toHaveLength(3);
  });
});
