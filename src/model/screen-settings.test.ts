import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { DashboardPackage, JsonObject, Screen } from './dashboard';
import { serializeDjson } from './export-djson';
import { parseDjson } from './parse-djson';
import {
  attachedLayer,
  screenKind,
  setAllowOverlays,
  setAttachedLayer,
  setScreenBackgroundColor,
  setScreenBackgroundImage,
  setScreenExpression,
  setScreenKind,
  setScreenLimit,
  setScreenRole,
  widgetRolesApply,
} from './screen-settings';

const FILE = 'Test.djson';

function parsed(screens: JsonObject[], fileName = FILE, rest: JsonObject = {}) {
  const read = parseDjson(strToU8(JSON.stringify({ ...rest, Screens: screens })), fileName);
  if (!read.ok) throw new Error(read.error.message);
  return { fileName, dashboard: read.value, metadata: null, images: null };
}

function packageOf(screens: JsonObject[], rest: JsonObject = {}): DashboardPackage {
  return {
    folderName: 'Test',
    main: parsed(screens, FILE, rest),
    widgets: [],
    fonts: [],
    otherFiles: [],
  };
}

const isWritten = (value: unknown): value is { Screens: Screen[] } =>
  typeof value === 'object' && value !== null && 'Screens' in value;

/** The screens as written, without the identities import gives them. */
function screensOf(dashboardPackage: DashboardPackage): Screen[] {
  const text = serializeDjson(dashboardPackage.main.dashboard).replace(/^\uFEFF/, '');
  const parsed: unknown = JSON.parse(text);
  if (!isWritten(parsed)) throw new Error('No screens');
  return parsed.Screens;
}

const written = (dashboardPackage: DashboardPackage) =>
  serializeDjson(dashboardPackage.main.dashboard);

describe('setScreenKind', () => {
  const screen = {
    Name: 'A',
    Unknown: { kept: 1 },
    IsForegroundLayer: false,
    IsOverlayLayer: false,
    InGameScreen: true,
    IsBackgroundLayer: false,
    OverlayMinDuration: 3,
    Items: [],
  };

  it.each([
    ['overlay', false, true, false],
    ['background', false, false, true],
    ['foreground', true, false, false],
  ] as const)('writes the flags of %s and keeps every other key in place', (kind, fg, ov, bg) => {
    const before = packageOf([screen]);
    const { dashboardPackage } = setScreenKind(before, FILE, 0, kind);
    const [after] = screensOf(dashboardPackage);
    expect(after).toEqual({
      ...screen,
      IsForegroundLayer: fg,
      IsOverlayLayer: ov,
      IsBackgroundLayer: bg,
    });
    expect(Object.keys(after ?? {})).toEqual(Object.keys(screen));
    const back = setScreenKind(dashboardPackage, FILE, 0, 'normal').dashboardPackage;
    expect(written(back)).toBe(written(before));
  });

  it('adds the flags a file omits, and changes nothing for the kind it already is', () => {
    const before = packageOf([{ Name: 'A' }]);
    expect(setScreenKind(before, FILE, 0, 'normal').dashboardPackage).toBe(before);
    const after = setScreenKind(before, FILE, 0, 'overlay').dashboardPackage;
    expect(screensOf(after)[0]).toEqual({
      Name: 'A',
      IsForegroundLayer: false,
      IsOverlayLayer: true,
      IsBackgroundLayer: false,
    });
  });

  it('calls several flags mixed and leaves them until a kind is chosen', () => {
    const before = packageOf([{ IsOverlayLayer: true, IsBackgroundLayer: true }]);
    expect(screenKind(screensOf(before)[0] ?? {})).toBe('mixed');
    const after = setScreenKind(before, FILE, 0, 'overlay').dashboardPackage;
    expect(screenKind(screensOf(after)[0] ?? {})).toBe('overlay');
  });

  it('detaches the screens that used it as the layer it stops being', () => {
    const before = packageOf([
      { ScreenId: 'back', IsBackgroundLayer: true },
      { ScreenId: 'a', BackgroundLayerScreenId: 'back', ForegroundLayerScreenId: 'back' },
      { ScreenId: 'b', BackgroundLayerScreenId: 'back' },
    ]);
    const changed = setScreenKind(before, FILE, 0, 'normal');
    expect(changed.detached).toEqual([
      { screenIndex: 1, layer: 'background' },
      { screenIndex: 2, layer: 'background' },
    ]);
    const after = screensOf(changed.dashboardPackage);
    expect(after[1]).toEqual({ ScreenId: 'a', ForegroundLayerScreenId: 'back' });
    expect(after[2]).toEqual({ ScreenId: 'b' });
  });

  it('keeps the references that name an earlier screen with the same id', () => {
    const before = packageOf([
      { ScreenId: 'x', IsBackgroundLayer: true },
      { ScreenId: 'x', IsBackgroundLayer: true },
      { BackgroundLayerScreenId: 'x' },
    ]);
    const changed = setScreenKind(before, FILE, 1, 'normal');
    expect(changed.detached).toEqual([]);
    expect(screensOf(changed.dashboardPackage)[2]).toEqual({ BackgroundLayerScreenId: 'x' });
  });
});

describe('setAttachedLayer', () => {
  it("stores the layer screen's ScreenId, and none removes the key", () => {
    const before = packageOf([{ ScreenId: 'back', IsBackgroundLayer: true }, { ScreenId: 'a' }]);
    const after = setAttachedLayer(before, FILE, 1, 'background', 0, 'new');
    expect(screensOf(after)[1]).toEqual({ ScreenId: 'a', BackgroundLayerScreenId: 'back' });
    expect(setAttachedLayer(after, FILE, 1, 'background', 0, 'new')).toBe(after);
    const none = setAttachedLayer(after, FILE, 1, 'background', null, 'new');
    expect(written(none)).toBe(written(before));
  });

  const unusable: [string, JsonObject[], number][] = [
    ['missing', [{ IsForegroundLayer: true }, { ScreenId: 'a' }], 0],
    ['repeated', [{ ScreenId: 'a' }, { ScreenId: 'a', IsForegroundLayer: true }], 1],
  ];
  it.each(unusable)('gives a layer screen with a %s id a new one', (_, screens, layerIndex) => {
    const before = packageOf([...screens, { ScreenId: 'c' }]);
    const after = setAttachedLayer(before, FILE, 2, 'foreground', layerIndex, 'new');
    expect(screensOf(after)[layerIndex]?.ScreenId).toBe('new');
    expect(screensOf(after)[2]?.ForegroundLayerScreenId).toBe('new');
    expect(attachedLayer(screensOf(after), screensOf(after)[2] ?? {}, 'foreground')).toEqual({
      state: 'found',
      screenIndex: layerIndex,
    });
  });

  it('says when the file has no screen with the written id', () => {
    const screens = screensOf(packageOf([{ BackgroundLayerScreenId: 'gone' }]));
    expect(attachedLayer(screens, screens[0] ?? {}, 'background')).toEqual({
      state: 'missing',
      id: 'gone',
    });
  });
});

describe('the other settings', () => {
  it('brings the role lists of the metadata up to date', () => {
    const before = packageOf([{ InGameScreen: true }, { InGameScreen: false }], {
      Metadata: { InGameScreensIndexs: [0], MainPreviewIndex: 0 },
    });
    const after = setScreenRole(
      setScreenRole(before, FILE, 1, 'InGameScreen', true),
      FILE,
      0,
      'InGameScreen',
      false,
    );
    expect(after.main.dashboard.Metadata).toEqual({
      InGameScreensIndexs: [1],
      MainPreviewIndex: 1,
    });
  });

  it('writes nothing for what a missing key already means', () => {
    const before = packageOf([{}]);
    expect(setScreenRole(before, FILE, 0, 'PitScreen', false)).toBe(before);
    expect(setAllowOverlays(before, FILE, 0, true)).toBe(before);
    expect(setScreenLimit(before, FILE, 0, 'RenderingSkip', 0)).toBe(before);
    expect(setScreenBackgroundImage(before, FILE, 0, null)).toBe(before);
    expect(setScreenExpression(before, FILE, 0, 'ScreenEnabledExpression', '')).toBe(before);
  });

  it('changes a colour, an image and a formula, keeping what else they hold', () => {
    let after = packageOf([{ OverlayTriggerExpression: { Expression: '', Interpreter: 0 } }]);
    after = setScreenExpression(after, FILE, 0, 'OverlayTriggerExpression', '[IsInPitLane]');
    after = setScreenBackgroundColor(after, FILE, 0, '#FF000001');
    after = setScreenBackgroundImage(after, FILE, 0, 'pic');
    expect(screensOf(after)[0]).toEqual({
      OverlayTriggerExpression: { Expression: '[IsInPitLane]', Interpreter: 0 },
      BackgroundColor: '#FF000001',
      Background: 'pic',
    });
  });
});

describe('widgetRolesApply', () => {
  const widget = (props: JsonObject) => ({
    $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.WidgetItem, SimHub.Plugins',
    FileName: 'page.djson',
    ...props,
  });
  const layer = (child: JsonObject) => ({
    $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.Layer, SimHub.Plugins',
    Childrens: [child],
  });

  it.each([
    [false, {}],
    [true, { EnableScreenRolesAndActivation: true }],
    [false, { EnableScreenRolesAndActivation: true, FreezePageChanges: true }],
    [true, { Bindings: { EnableScreenRolesAndActivation: { Mode: 2 } } }],
  ])('is %s for a widget item with %j', (applies, props) => {
    const dashboardPackage = {
      ...packageOf([{ Items: [layer(widget(props))] }]),
      widgets: [parsed([{}], 'Page.djson')],
    };
    expect(widgetRolesApply(dashboardPackage, 'Page.djson')).toBe(applies);
  });
});
