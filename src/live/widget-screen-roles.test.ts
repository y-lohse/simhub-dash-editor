// A widget with `EnableScreenRolesAndActivation`: docs/format/simhub-item-model.md, "Widgets in a
// frame".
import { describe, expect, it } from 'vitest';
import { int32 } from '../formula/values';
import type { DashboardFile, Screen, WidgetItem } from '../model/dashboard';
import { computeScreen } from './compute-screen';
import { createLiveState, type LiveState } from './live-state';
import type { GameState } from './screen-choice';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

const role = (InGameScreen: boolean, IdleScreen: boolean, expression = ''): Screen => ({
  InGameScreen,
  IdleScreen,
  PitScreen: false,
  ScreenEnabledExpression: { Expression: expression },
  Items: [],
});

const file = (fileName: string, Screens: Screen[]): DashboardFile => ({
  fileName,
  dashboard: { BaseWidth: 100, BaseHeight: 50, Screens },
  metadata: null,
  images: null,
});

function shows(
  screens: Screen[],
  props: Partial<WidgetItem['props']>,
  {
    state = createLiveState(),
    gameState = 'driving',
    gear = 1,
  }: { state?: LiveState; gameState?: GameState; gear?: number } = {},
) {
  const item: WidgetItem = {
    kind: 'WidgetItem',
    props: {
      $type: `${MODELS}.WidgetItem, SimHub.Plugins`,
      Name: 'w',
      Visible: true,
      FileName: 'W.djson',
      InitialScreenIndex: 0,
      EnableScreenRolesAndActivation: true,
      ...props,
    },
  };
  const screen: Screen = { Items: [item] };
  const result = computeScreen(
    file('Main.djson', [screen]),
    screen,
    [file('W.djson', screens)],
    {
      inputs: new Map([['DataCorePlugin.GameData.Gear', int32(gear)]]),
      field: [],
      hardware: new Map(),
    },
    { nowMs: 0, random: () => 0 },
    state,
    gameState,
  );
  return { index: result.widgets.get('0')?.screenIndex, problems: result.problems };
}

describe('screen roles and formulas in a widget', () => {
  const byRole = [role(false, true), role(true, false), role(true, false)];

  it('shows a screen of the mode’s role, the first screen when it fits', () => {
    expect(shows(byRole, {}).index).toBe(1);
    expect(shows(byRole, { InitialScreenIndex: 2 }).index).toBe(2);
    expect(shows(byRole, { InitialScreenIndex: 2 }, { gameState: 'idle' }).index).toBe(0);
  });

  it('leaves the first screen as it is without the switch', () => {
    expect(shows(byRole, { EnableScreenRolesAndActivation: false }).index).toBe(0);
    expect(shows(byRole, { EnableScreenRolesAndActivation: undefined }).index).toBe(0);
  });

  it('follows the screen formulas and stays while the shown screen is on', () => {
    const screens = [role(true, true, '[Gear] > 1'), role(true, true)];
    const state = createLiveState();
    expect(shows(screens, {}, { state, gear: 2 }).index).toBe(0);
    expect(shows(screens, {}, { state, gear: 1 }).index).toBe(1);
    expect(shows(screens, {}, { state, gear: 2 }).index).toBe(1);
  });

  it('goes to another first screen when it is changed', () => {
    const screens = [role(true, true), role(true, true)];
    const state = createLiveState();
    expect(shows(screens, {}, { state }).index).toBe(0);
    expect(shows(screens, { InitialScreenIndex: 1 }, { state }).index).toBe(1);
  });

  it('keeps the first screen with a fixed page', () => {
    expect(shows(byRole, { FreezePageChanges: true }).index).toBe(0);
  });

  it('lists a failing screen formula on the widget item', () => {
    const { problems } = shows([role(true, true, '('), role(true, true)], {});
    expect(problems).toMatchObject([
      { item: 'WidgetItem "w"', property: 'EnableScreenRolesAndActivation' },
    ]);
    expect(problems[0]?.reason).toContain('W.djson › screen 1 ScreenEnabledExpression');
  });
});
