import { describe, expect, it } from 'vitest';
import { double, int32, type FormulaValue } from '../formula/values';
import type { DashboardFile, DashboardVariable, Screen, TextItem } from '../model/dashboard';
import { computeDashboardFrame } from './compute-frame';
import type { TestValues } from './live-formula';
import { createLiveState, type LiveState } from './live-state';
import { chooseScreen, type GameState } from './screen-choice';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

type Role = 'game' | 'pit' | 'idle';

function screen(name: string, roles: Role[], extra: Partial<Screen> = {}): Screen {
  return {
    Name: name,
    InGameScreen: roles.includes('game'),
    PitScreen: roles.includes('pit'),
    IdleScreen: roles.includes('idle'),
    Items: [],
    ...extra,
  };
}

function enabledBy(expression: string): Partial<Screen> {
  return { ScreenEnabledExpression: { Expression: expression } };
}

function file(screens: Screen[], variables: DashboardVariable[] = []): DashboardFile {
  return {
    fileName: 'Test.djson',
    dashboard: { Variables: { DashboardVariables: variables }, Screens: screens },
    metadata: null,
    images: null,
  };
}

function testValues(inputs: Record<string, FormulaValue> = {}): TestValues {
  return {
    inputs: new Map(
      Object.entries(inputs).map(([name, value]) => [`DataCorePlugin.GameData.${name}`, value]),
    ),
    field: [],
    hardware: new Map(),
  };
}

const time = { nowMs: 0, random: () => 0.5 };

/** The chosen screen's name after each frame, on one live state. */
function chosen(
  dashboard: DashboardFile,
  frames: { state: GameState; inputs?: Record<string, FormulaValue> }[],
  state: LiveState = createLiveState(),
): (string | undefined)[] {
  return frames.map(({ state: gameState, inputs }) => {
    const choice = chooseScreen(dashboard, gameState, testValues(inputs), time, state);
    return choice.screenIndex === null
      ? undefined
      : dashboard.dashboard.Screens?.[choice.screenIndex]?.Name;
  });
}

const ROLES = file([
  screen('Race', ['game']),
  screen('Pit lane', ['pit']),
  screen('Garage', ['idle']),
]);

describe('chooseScreen', () => {
  it('shows the screen carrying the role of each game state', () => {
    expect(chosen(ROLES, [{ state: 'driving' }])).toEqual(['Race']);
    expect(chosen(ROLES, [{ state: 'inPits' }])).toEqual(['Pit lane']);
    expect(chosen(ROLES, [{ state: 'idle' }])).toEqual(['Garage']);
  });

  it('names the mode it chose for', () => {
    const state = createLiveState();
    const modes = (['driving', 'inPits', 'idle'] as const).map(
      (gameState) => chooseScreen(ROLES, gameState, testValues(), time, state).mode,
    );
    expect(modes).toEqual(['inGame', 'pit', 'idle']);
  });

  it('takes the first enabled screen carrying the role', () => {
    const dashboard = file([
      screen('Garage', ['idle']),
      screen('Race 1', ['game']),
      screen('Race 2', ['game']),
    ]);
    expect(chosen(dashboard, [{ state: 'driving' }])).toEqual(['Race 1']);
  });

  it('shows an in-game screen in the pits when no screen carries the pit role', () => {
    const dashboard = file([screen('Garage', ['idle']), screen('Race', ['game'])]);
    expect(chosen(dashboard, [{ state: 'inPits' }])).toEqual(['Race']);
  });

  it('shows a pit screen only while an in-game screen is enabled too', () => {
    const dashboard = file([screen('Garage', ['idle']), screen('Pit lane', ['pit'])]);
    expect(chosen(dashboard, [{ state: 'inPits' }])).toEqual(['Garage']);
  });

  it('shows an idle screen while driving when no screen carries the in-game role', () => {
    const dashboard = file([screen('Pit lane', ['pit']), screen('Garage', ['idle'])]);
    expect(chosen(dashboard, [{ state: 'driving' }])).toEqual(['Garage']);
  });

  it('picks from every enabled screen when no screen carries a fitting role', () => {
    const dashboard = file([
      screen('Off', [], enabledBy('0')),
      screen('Race', ['game']),
      screen('Pit lane', ['pit']),
    ]);
    const state = createLiveState();
    expect(chosen(dashboard, [{ state: 'idle' }], state)).toEqual(['Race']);
    expect(chooseScreen(dashboard, 'idle', testValues(), time, state).mode).toBe('any');
  });

  it('skips a screen its formula turns off, for every role', () => {
    const dashboard = file([
      screen('Race 1', ['game', 'pit', 'idle'], enabledBy('[Flag]')),
      screen('Race 2', ['game', 'pit', 'idle']),
    ]);
    for (const state of ['driving', 'inPits', 'idle'] as const) {
      expect(chosen(dashboard, [{ state, inputs: { Flag: false } }])).toEqual(['Race 2']);
      expect(chosen(dashboard, [{ state, inputs: { Flag: true } }])).toEqual(['Race 1']);
    }
  });

  it('counts a screen as on while its formula is above zero', () => {
    const dashboard = file([
      screen('Race 1', ['game'], enabledBy('[N]')),
      screen('Race 2', ['game']),
    ]);
    const at = (value: FormulaValue) =>
      chosen(dashboard, [{ state: 'driving', inputs: { N: value } }]);
    expect(at(double(0.5))).toEqual(['Race 1']);
    expect(at('2')).toEqual(['Race 1']);
    expect(at(int32(0))).toEqual(['Race 2']);
    expect(at(int32(-1))).toEqual(['Race 2']);
    expect(at(null)).toEqual(['Race 2']);
  });

  it('reports the enabled state of every screen', () => {
    const dashboard = file([
      screen('A', ['game'], enabledBy('[Flag]')),
      screen('B', ['game'], enabledBy('')),
      screen('C', ['game']),
    ]);
    const choice = chooseScreen(
      dashboard,
      'driving',
      testValues({ Flag: false }),
      time,
      createLiveState(),
    );
    expect(choice.enabled).toEqual([false, true, true]);
  });

  it('turns a screen off and names it when its formula fails', () => {
    const dashboard = file([
      screen('Broken', ['game'], enabledBy('1 +')),
      screen('Word', ['game'], enabledBy("'abc'")),
      screen('Script', ['game'], {
        ScreenEnabledExpression: { Expression: 'return 1', Interpreter: 1 },
      }),
      screen('Race', ['game']),
    ]);
    const choice = chooseScreen(dashboard, 'driving', testValues(), time, createLiveState());
    expect(choice.screenIndex).toBe(3);
    expect(choice.problems.map(({ screen: name }) => name)).toEqual(['Broken', 'Word', 'Script']);
    expect(choice.problems[0]).toMatchObject({ file: 'Test.djson' });
    expect(choice.problems[0]?.reason).toMatch(/^syntax error: .*; the screen counts as off$/);
    expect(choice.problems[1]?.reason).toBe('"abc" is not a number; the screen counts as off');
    expect(choice.problems[2]?.reason).toMatch(/JavaScript/);
  });

  it('never chooses an overlay, background or foreground screen', () => {
    const dashboard = file([
      screen('Overlay', ['game', 'pit', 'idle'], { IsOverlayLayer: true }),
      screen('Background', ['game', 'pit', 'idle'], { IsBackgroundLayer: true }),
      screen('Foreground', ['game', 'pit', 'idle'], { IsForegroundLayer: true }),
      screen('Race', ['game']),
      screen('Garage', ['idle']),
    ]);
    expect(
      chosen(dashboard, [{ state: 'driving' }, { state: 'inPits' }, { state: 'idle' }]),
    ).toEqual(['Race', 'Race', 'Garage']);
  });

  it('keeps the current screen while the mode stays, even when an earlier one turns on', () => {
    const dashboard = file([
      screen('Race 1', ['game'], enabledBy('[Flag]')),
      screen('Race 2', ['game']),
    ]);
    expect(
      chosen(dashboard, [
        { state: 'driving', inputs: { Flag: false } },
        { state: 'driving', inputs: { Flag: true } },
      ]),
    ).toEqual(['Race 2', 'Race 2']);
  });

  it('remembers the screen of each game state across switches', () => {
    const dashboard = file([
      screen('Race 1', ['game'], enabledBy('[Flag]')),
      screen('Race 2', ['game']),
      screen('Garage 1', ['idle'], enabledBy('[Flag]')),
      screen('Garage 2', ['idle']),
    ]);
    expect(
      chosen(dashboard, [
        { state: 'driving', inputs: { Flag: false } },
        { state: 'idle', inputs: { Flag: false } },
        { state: 'driving', inputs: { Flag: true } },
        { state: 'idle', inputs: { Flag: true } },
      ]),
    ).toEqual(['Race 2', 'Garage 2', 'Race 2', 'Garage 2']);
  });

  it('moves on to the first fitting screen when the remembered one turns off', () => {
    const dashboard = file([
      screen('Race 1', ['game'], enabledBy('[A]')),
      screen('Race 2', ['game'], enabledBy('[B]')),
      screen('Garage', ['idle']),
    ]);
    expect(
      chosen(dashboard, [
        { state: 'driving', inputs: { A: false, B: true } },
        { state: 'idle', inputs: { A: false, B: true } },
        { state: 'driving', inputs: { A: true, B: false } },
      ]),
    ).toEqual(['Race 2', 'Garage', 'Race 1']);
  });

  it('keeps the current screen when every screen is off', () => {
    const dashboard = file([
      screen('Race', ['game'], enabledBy('[Flag]')),
      screen('Garage', ['idle'], enabledBy('[Flag]')),
    ]);
    expect(
      chosen(dashboard, [
        { state: 'idle', inputs: { Flag: true } },
        { state: 'driving', inputs: { Flag: false } },
      ]),
    ).toEqual(['Garage', 'Garage']);
  });

  it('starts on the first screen that is not a layer when every screen is off', () => {
    const dashboard = file([
      screen('Overlay', ['game'], { IsOverlayLayer: true }),
      screen('Race', ['game'], enabledBy('0')),
      screen('Garage', ['idle'], enabledBy('0')),
    ]);
    expect(chosen(dashboard, [{ state: 'idle' }])).toEqual(['Race']);
  });

  it('chooses nothing in a file without screens', () => {
    expect(chosen(file([]), [{ state: 'driving' }])).toEqual([undefined]);
  });
});

function boundName(): TextItem {
  return {
    kind: 'TextItem',
    props: {
      $type: `${MODELS}.TextItem, SimHub.Plugins`,
      Name: 'label',
      Visible: true,
      Text: '',
      Bindings: {
        Text: {
          kind: 'Formula',
          props: { Mode: 2, Formula: { Expression: 'activescreenname()' } },
        },
      },
    },
  };
}

function variable(name: string, expression: string, beforeScreenRoles: boolean): DashboardVariable {
  return {
    VariableName: name,
    ValueExpression: { Expression: expression },
    EvaluateOnlyOnce: false,
    EvaluateBeforeScreenRoles: beforeScreenRoles,
  };
}

describe('computeDashboardFrame', () => {
  const run = (
    dashboard: DashboardFile,
    frames: { inputs?: Record<string, FormulaValue>; pick?: number }[],
    state = createLiveState(),
  ) =>
    frames.map(({ inputs, pick }) =>
      computeDashboardFrame(
        dashboard,
        [],
        'driving',
        pick === undefined ? null : { file: dashboard, screenIndex: pick },
        testValues(inputs),
        time,
        state,
      ),
    );

  it('lets a screen formula read a before-screen-roles variable of the same frame', () => {
    const dashboard = file(
      [screen('Race 1', ['game'], enabledBy('[variable.On]')), screen('Race 2', ['game'])],
      [variable('On', '[Flag]', true)],
    );
    const frames = run(dashboard, [{ inputs: { Flag: true } }]);
    expect(frames.map(({ shown }) => shown?.screenIndex)).toEqual([0]);
  });

  it('lets a screen formula read only last frame’s value of a variable computed after it', () => {
    const dashboard = file(
      [screen('Race 1', ['game'], enabledBy('[variable.On]')), screen('Race 2', ['game'])],
      [variable('On', '[Flag]', false)],
    );
    const frames = run(dashboard, [{ inputs: { Flag: true } }, { inputs: { Flag: true } }]);
    expect(frames.map(({ choice }) => choice.enabled[0])).toEqual([false, true]);
  });

  it('computes the bindings of the chosen screen', () => {
    const dashboard = file([
      screen('Garage', ['idle'], { Items: [boundName()] }),
      screen('Race', ['game'], { Items: [boundName()] }),
    ]);
    const [frame] = run(dashboard, [{}]);
    expect(frame?.shown?.screenIndex).toBe(1);
    expect(frame?.live?.screen.Items?.[0]?.props).toMatchObject({ Text: 'Race' });
  });

  it('shows a picked screen while still choosing one', () => {
    const dashboard = file([
      screen('Garage', ['idle'], { Items: [boundName()] }),
      screen('Race', ['game']),
    ]);
    const [frame] = run(dashboard, [{ pick: 0 }]);
    expect(frame?.shown?.screenIndex).toBe(0);
    expect(frame?.choice.screenIndex).toBe(1);
    expect(frame?.live?.screen.Items?.[0]?.props).toMatchObject({ Text: 'Garage' });
  });

  it('shows nothing for a file without screens', () => {
    const [frame] = run(file([]), [{}]);
    expect(frame).toMatchObject({ shown: null, live: null });
  });
});
