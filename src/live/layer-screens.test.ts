import { describe, expect, it } from 'vitest';
import { double, type FormulaValue } from '../formula/values';
import type { DashboardFile, Screen, TextItem } from '../model/dashboard';
import { computeDashboardFrame, type DashboardFrame } from './compute-frame';
import type { TestValues } from './live-formula';
import { createLiveState, type LiveState } from './live-state';
import type { GameState } from './screen-choice';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

function screen(name: string, extra: Partial<Screen> = {}): Screen {
  return { Name: name, InGameScreen: true, Items: [], ...extra };
}

function overlay(name: string, trigger: string, extra: Partial<Screen> = {}): Screen {
  return screen(name, {
    IsOverlayLayer: true,
    OverlayTriggerExpression: { Expression: trigger },
    ...extra,
  });
}

function boundText(name: string, expression: string): TextItem {
  return {
    kind: 'TextItem',
    props: {
      $type: `${MODELS}.TextItem, SimHub.Plugins`,
      Name: name,
      Visible: true,
      Text: 'written',
      Bindings: {
        Text: { kind: 'Formula', props: { Mode: 2, Formula: { Expression: expression } } },
      },
    },
  };
}

function file(screens: Screen[]): DashboardFile {
  return { fileName: 'Test.djson', dashboard: { Screens: screens }, metadata: null, images: null };
}

function testValues(inputs: Record<string, FormulaValue>): TestValues {
  return {
    inputs: new Map(
      Object.entries(inputs).map(([name, value]) => [`DataCorePlugin.GameData.${name}`, value]),
    ),
    field: [],
    hardware: new Map(),
  };
}

interface Step {
  readonly nowMs: number;
  readonly inputs?: Record<string, FormulaValue>;
  readonly gameState?: GameState;
}

/** Runs the frames on one live state and gives each frame. */
function frames(dashboard: DashboardFile, steps: Step[], state: LiveState = createLiveState()) {
  return steps.map(({ nowMs, inputs = {}, gameState = 'driving' }) =>
    computeDashboardFrame(
      dashboard,
      [],
      gameState,
      null,
      testValues(inputs),
      { nowMs, random: () => 0.5 },
      state,
    ),
  );
}

const names = (layers: DashboardFrame['layers']['below']) =>
  layers.map(({ screen: { Name } }) => Name);

/** The overlays drawn on each frame, by name. */
function shownOverlays(dashboard: DashboardFile, steps: Step[]): (string | undefined)[][] {
  return frames(dashboard, steps).map(({ layers }) => names(layers.above));
}

const on = { Alert: true };
const off = { Alert: false };

describe('overlay screens', () => {
  it('are drawn while their trigger formula is true', () => {
    const dashboard = file([screen('Race'), overlay('Pop', '[Alert]')]);
    expect(
      shownOverlays(dashboard, [
        { nowMs: 0, inputs: off },
        { nowMs: 100, inputs: on },
        { nowMs: 200, inputs: on },
        { nowMs: 300, inputs: off },
      ]),
    ).toEqual([[], ['Pop'], ['Pop'], []]);
  });

  it('are always drawn with a blank or missing trigger', () => {
    const dashboard = file([
      screen('Race'),
      overlay('Blank', ' '),
      overlay('Empty', ''),
      screen('Missing', { IsOverlayLayer: true }),
    ]);
    expect(
      shownOverlays(dashboard, [
        { nowMs: 0, inputs: off },
        { nowMs: 100, inputs: on },
      ]),
    ).toEqual([
      ['Blank', 'Empty', 'Missing'],
      ['Blank', 'Empty', 'Missing'],
    ]);
  });

  it('stay drawn for the minimum duration, in seconds, after the trigger drops', () => {
    const dashboard = file([screen('Race'), overlay('Pop', '[Alert]', { OverlayMinDuration: 2 })]);
    expect(
      shownOverlays(dashboard, [
        { nowMs: 1000, inputs: on },
        { nowMs: 1500, inputs: off },
        { nowMs: 2999, inputs: off },
        { nowMs: 3000, inputs: off },
      ]),
    ).toEqual([['Pop'], ['Pop'], ['Pop'], []]);
  });

  it('hide after the trigger drops once the minimum duration has passed', () => {
    const dashboard = file([screen('Race'), overlay('Pop', '[Alert]', { OverlayMinDuration: 1 })]);
    expect(
      shownOverlays(dashboard, [
        { nowMs: 0, inputs: on },
        { nowMs: 5000, inputs: on },
        { nowMs: 5100, inputs: off },
      ]),
    ).toEqual([['Pop'], ['Pop'], []]);
  });

  it('hide after the maximum duration while still triggered, until the trigger drops', () => {
    const dashboard = file([screen('Race'), overlay('Pop', '[Alert]', { OverlayMaxDuration: 1 })]);
    expect(
      shownOverlays(dashboard, [
        { nowMs: 0, inputs: on },
        { nowMs: 999, inputs: on },
        { nowMs: 1000, inputs: on },
        { nowMs: 5000, inputs: on },
        { nowMs: 5100, inputs: off },
        { nowMs: 5200, inputs: on },
        { nowMs: 6199, inputs: on },
        { nowMs: 6200, inputs: on },
      ]),
    ).toEqual([['Pop'], ['Pop'], [], [], [], ['Pop'], ['Pop'], []]);
  });

  it('hide at the maximum duration even within the minimum one', () => {
    const dashboard = file([
      screen('Race'),
      overlay('Pop', '[Alert]', { OverlayMinDuration: 5, OverlayMaxDuration: 1 }),
    ]);
    expect(
      shownOverlays(dashboard, [
        { nowMs: 0, inputs: on },
        { nowMs: 100, inputs: off },
        { nowMs: 999, inputs: off },
        { nowMs: 1000, inputs: off },
        { nowMs: 1100, inputs: on },
      ]),
    ).toEqual([['Pop'], ['Pop'], ['Pop'], [], ['Pop']]);
  });

  it('take 0, a negative or a missing duration as no limit', () => {
    const dashboard = file([
      screen('Race'),
      overlay('Zero', '[Alert]', { OverlayMinDuration: 0, OverlayMaxDuration: 0 }),
      overlay('Negative', '[Alert]', { OverlayMinDuration: -1, OverlayMaxDuration: -1 }),
      overlay('Missing', '[Alert]'),
    ]);
    expect(
      shownOverlays(dashboard, [
        { nowMs: 0, inputs: on },
        { nowMs: 600_000, inputs: on },
        { nowMs: 600_001, inputs: off },
      ]),
    ).toEqual([['Zero', 'Negative', 'Missing'], ['Zero', 'Negative', 'Missing'], []]);
  });

  it('are not drawn over a main screen whose AllowOverlays is false', () => {
    const dashboard = file([
      screen('Race', { AllowOverlays: false }),
      screen('Garage', { InGameScreen: false, IdleScreen: true }),
      overlay('Pop', '[Alert]'),
    ]);
    const [race, garage] = frames(dashboard, [
      { nowMs: 0, inputs: on },
      { nowMs: 100, inputs: on, gameState: 'idle' },
    ]);
    expect(race?.shown?.screenIndex).toBe(0);
    expect(names(race?.layers.above ?? [])).toEqual([]);
    // A missing AllowOverlays lets them in.
    expect(garage?.shown?.screenIndex).toBe(1);
    expect(names(garage?.layers.above ?? [])).toEqual(['Pop']);
  });

  it('keep following their trigger and durations while a screen refuses them', () => {
    const dashboard = file([
      screen('Race', { AllowOverlays: false }),
      screen('Garage', { InGameScreen: false, IdleScreen: true, AllowOverlays: true }),
      overlay('Pop', '[Alert]', { OverlayMaxDuration: 1 }),
    ]);
    const drawn = frames(dashboard, [
      { nowMs: 0, inputs: on },
      { nowMs: 500, inputs: on, gameState: 'idle' },
      { nowMs: 1000, inputs: on, gameState: 'idle' },
    ]).map(({ layers }) => names(layers.above));
    expect(drawn).toEqual([[], ['Pop'], []]);
  });

  it('are drawn together in screen order, the last on top', () => {
    const dashboard = file([
      overlay('Second', '[Alert]'),
      screen('Race'),
      overlay('First', 'true'),
      overlay('Third', '[Alert]'),
    ]);
    expect(
      shownOverlays(dashboard, [
        { nowMs: 0, inputs: off },
        { nowMs: 100, inputs: on },
      ]),
    ).toEqual([['First'], ['Second', 'First', 'Third']]);
  });

  it('list a trigger formula that fails as a screen formula problem, not triggered', () => {
    const dashboard = file([screen('Race'), overlay('Pop', '1 +'), overlay('Word', "'abc'")]);
    const [frame] = frames(dashboard, [{ nowMs: 0 }]);
    expect(names(frame?.layers.above ?? [])).toEqual([]);
    const problems = frame?.choice.problems ?? [];
    expect(problems[0]).toMatchObject({
      file: 'Test.djson',
      screen: 'Pop',
      property: 'OverlayTriggerExpression',
    });
    expect(problems[0]?.reason).toMatch(/^syntax error: .*; the overlay counts as not triggered$/);
    expect(problems.slice(1)).toEqual([
      {
        file: 'Test.djson',
        screen: 'Word',
        property: 'OverlayTriggerExpression',
        reason: '"abc" is not a number; the overlay counts as not triggered',
      },
    ]);
  });
});

describe('background and foreground layer screens', () => {
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${String(n)}`;
  const dashboard = file([
    screen('Front', { IsForegroundLayer: true, ScreenId: id(1) }),
    screen('Race', { BackgroundLayerScreenId: id(3), ForegroundLayerScreenId: id(1) }),
    screen('Other back', { IsBackgroundLayer: true, ScreenId: id(2) }),
    screen('Back', { IsBackgroundLayer: true, ScreenId: id(3) }),
    overlay('Pop', 'true'),
    screen('Other front', { IsForegroundLayer: true, ScreenId: id(4) }),
  ]);

  it('are the ones the main screen names by ScreenId, under and over it, overlays last', () => {
    const [frame] = frames(dashboard, [{ nowMs: 0 }]);
    expect(frame?.shown?.screenIndex).toBe(1);
    expect(names(frame?.layers.below ?? [])).toEqual(['Back']);
    expect(names(frame?.layers.above ?? [])).toEqual(['Front', 'Pop']);
    expect(frame?.choice.problems).toEqual([]);
  });

  it('are not drawn with a main screen that names none', () => {
    const bare = file([
      screen('Race'),
      screen('Back', { IsBackgroundLayer: true, ScreenId: id(1) }),
      screen('Front', { IsForegroundLayer: true, ScreenId: id(2) }),
      overlay('Pop', 'true'),
    ]);
    const [frame] = frames(bare, [{ nowMs: 0 }]);
    expect(names(frame?.layers.below ?? [])).toEqual([]);
    expect(names(frame?.layers.above ?? [])).toEqual(['Pop']);
  });

  it('follow the main screen: each screen draws its own', () => {
    const two = file([
      screen('Race', { BackgroundLayerScreenId: id(1), ForegroundLayerScreenId: id(3) }),
      screen('Garage', {
        InGameScreen: false,
        IdleScreen: true,
        BackgroundLayerScreenId: id(2),
        ForegroundLayerScreenId: id(4),
      }),
      screen('Race back', { IsBackgroundLayer: true, ScreenId: id(1) }),
      screen('Garage back', { IsBackgroundLayer: true, ScreenId: id(2) }),
      screen('Race front', { IsForegroundLayer: true, ScreenId: id(3) }),
      screen('Garage front', { IsForegroundLayer: true, ScreenId: id(4) }),
    ]);
    const drawn = frames(two, [{ nowMs: 0 }, { nowMs: 100, gameState: 'idle' }]).map(
      ({ layers }) => [names(layers.below), names(layers.above)],
    );
    expect(drawn).toEqual([
      [['Race back'], ['Race front']],
      [['Garage back'], ['Garage front']],
    ]);
  });

  it('draw nothing for a ScreenId no screen has, and list it as a problem', () => {
    const missing = file([
      screen('Race', { BackgroundLayerScreenId: id(8), ForegroundLayerScreenId: id(9) }),
      screen('Back', { IsBackgroundLayer: true, ScreenId: id(1) }),
      screen('Front', { IsForegroundLayer: true, ScreenId: id(2) }),
    ]);
    const [frame] = frames(missing, [{ nowMs: 0 }]);
    expect(frame?.layers).toEqual({ below: [], above: [] });
    expect(frame?.choice.problems).toEqual([
      {
        file: 'Test.djson',
        screen: 'Race',
        property: 'BackgroundLayerScreenId',
        reason: `no screen has ScreenId "${id(8)}"; no background layer is drawn`,
      },
      {
        file: 'Test.djson',
        screen: 'Race',
        property: 'ForegroundLayerScreenId',
        reason: `no screen has ScreenId "${id(9)}"; no foreground layer is drawn`,
      },
    ]);
  });

  it('are drawn with any main screen, whatever its AllowOverlays', () => {
    const refusing = file([
      screen('Race', {
        AllowOverlays: false,
        BackgroundLayerScreenId: id(1),
        ForegroundLayerScreenId: id(2),
      }),
      screen('Back', { IsBackgroundLayer: true, ScreenId: id(1) }),
      screen('Front', { IsForegroundLayer: true, ScreenId: id(2) }),
    ]);
    const [frame] = frames(refusing, [{ nowMs: 0 }]);
    expect(names(frame?.layers.below ?? [])).toEqual(['Back']);
    expect(names(frame?.layers.above ?? [])).toEqual(['Front']);
  });

  it('are not drawn while their screen formula is off', () => {
    const switched = file([
      screen('Race', { BackgroundLayerScreenId: id(1) }),
      screen('Back', {
        IsBackgroundLayer: true,
        ScreenId: id(1),
        ScreenEnabledExpression: { Expression: '[Alert]' },
      }),
      overlay('Pop', 'true', { ScreenEnabledExpression: { Expression: '[Alert]' } }),
    ]);
    const drawn = frames(switched, [
      { nowMs: 0, inputs: off },
      { nowMs: 100, inputs: on },
    ]).map(({ layers }) => [...names(layers.below), ...names(layers.above)]);
    expect(drawn).toEqual([[], ['Back', 'Pop']]);
  });

  it('are not drawn with a screen picked by hand that is itself a layer', () => {
    const state = createLiveState();
    const frame = computeDashboardFrame(
      dashboard,
      [],
      'driving',
      { file: dashboard, screenIndex: 3 },
      testValues({}),
      { nowMs: 0, random: () => 0.5 },
      state,
    );
    expect(frame.shown?.screenIndex).toBe(3);
    expect(frame.layers).toEqual({ below: [], above: [] });
  });
});

describe('a layer screen’s bindings', () => {
  it('are computed like a normal screen’s, with their own problems', () => {
    const dashboard = file([
      screen('Race', { Items: [boundText('Speed', '[Speed]')] }),
      overlay('Pop', 'true', {
        Items: [boundText('Speed', '[Speed] * 2'), boundText('Bad', '1 +')],
      }),
    ]);
    const [frame] = frames(dashboard, [{ nowMs: 0, inputs: { Speed: double(50) } }]);
    const pop = frame?.layers.above[0];
    expect(pop?.screenIndex).toBe(1);
    expect(pop?.screen.Items?.map((item) => item.kind === 'TextItem' && item.props.Text)).toEqual([
      '100',
      'written',
    ]);
    expect(frame?.live?.screen.Items?.[0]).toMatchObject({ props: { Text: '50' } });
    expect(pop?.problems).toEqual([
      expect.objectContaining({ file: 'Test.djson', screen: 'Pop', item: 'TextItem "Bad"' }),
    ]);
    expect(frame?.live?.problems).toEqual([]);
  });

  it('keep their own state, apart from the main screen’s item at the same path', () => {
    const width = (expression: string): TextItem => ({
      kind: 'TextItem',
      props: {
        $type: `${MODELS}.TextItem, SimHub.Plugins`,
        Name: 'Bar',
        Visible: true,
        Width: 10,
        Bindings: {
          Width: { kind: 'Formula', props: { Mode: 2, Formula: { Expression: expression } } },
        },
      },
    });
    const dashboard = file([
      screen('Race', { Items: [width('[Speed]')] }),
      overlay('Pop', 'true', { Items: [width("if([Speed] > 60, 'abc', [Speed] / 10)")] }),
    ]);
    const [, second] = frames(dashboard, [
      { nowMs: 0, inputs: { Speed: double(50) } },
      { nowMs: 100, inputs: { Speed: double(70) } },
    ]);
    expect(second?.live?.screen.Items?.[0]).toMatchObject({ props: { Width: 70 } });
    // Its failing binding keeps its own last value, not the main screen's.
    expect(second?.layers.above[0]?.screen.Items?.[0]).toMatchObject({ props: { Width: 5 } });
  });

  it('answer their own name for activescreenname() and the main screen’s for the root', () => {
    const dashboard = file([
      screen('Race'),
      overlay('Pop', 'true', {
        Items: [
          boundText('Active', 'activescreenname()'),
          boundText('Root', 'rootdashboardscreenname()'),
        ],
      }),
    ]);
    const [frame] = frames(dashboard, [{ nowMs: 0 }]);
    expect(
      frame?.layers.above[0]?.screen.Items?.map(
        (item) => item.kind === 'TextItem' && item.props.Text,
      ),
    ).toEqual(['Pop', 'Race']);
  });
});
