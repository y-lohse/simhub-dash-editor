import { describe, expect, it } from 'vitest';
import { double } from '../formula/values';
import type { Binding, DashboardFile, Item, Screen, TextItem } from '../model/dashboard';
import { computeScreen } from './compute-screen';
import { bindingResult, refreshStatus } from './item-inspection';
import { createLiveState, type LiveState } from './live-state';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

function formula(Expression: string): Binding {
  return { kind: 'Formula', props: { Mode: 2, Formula: { Expression } } };
}

function text(props: Partial<TextItem['props']> = {}): TextItem {
  return {
    kind: 'TextItem',
    props: {
      $type: `${MODELS}.TextItem, SimHub.Plugins`,
      Name: 'label',
      Visible: true,
      Left: 0,
      Top: 0,
      Width: 100,
      Height: 20,
      ...props,
    },
  };
}

function layer(children: Item[], extra: Partial<Screen> = {}): Item {
  return {
    kind: 'Layer',
    props: {
      $type: `${MODELS}.Layer, SimHub.Plugins`,
      Name: 'layer',
      Childrens: children,
      ...extra,
    },
  };
}

function file(items: Item[], screen: Partial<Screen> = {}): DashboardFile {
  return {
    fileName: 'Test.djson',
    dashboard: {
      Screens: [
        { Name: 'Other', Items: [] },
        { Name: 'Main', Items: items, ...screen },
      ],
    },
    metadata: null,
    images: null,
  };
}

function frame(dashboard: DashboardFile, state: LiveState, nowMs: number): void {
  const screen = dashboard.dashboard.Screens?.[1];
  if (screen === undefined) throw new Error('The test file has no second screen');
  computeScreen(
    dashboard,
    screen,
    [],
    {
      inputs: new Map([['DataCorePlugin.GameData.Speed', double(42)]]),
      field: [],
      hardware: new Map(),
    },
    { nowMs, random: () => 0 },
    state,
    'driving',
  );
}

const at = (path: string) => ({
  fileName: 'Test.djson',
  screenIndex: 1,
  screen: '1',
  path,
  ids: [],
});

describe('bindingResult', () => {
  it("gives the formula's result, the value set and the problems, sub-objects included", () => {
    const state = createLiveState();
    const item = text({
      Bindings: { Text: formula('[Speed] * 2'), TextColor: formula("'reddish'") },
      BorderStyle: { Bindings: { BorderTop: formula('[Speed] / 0.5') } },
    });
    frame(file([layer([item])]), state, 0);
    expect(bindingResult(state, at('0.0'), 'Text')).toEqual({
      result: double(84),
      value: '84',
      problems: [],
    });
    expect(bindingResult(state, at('0.0'), 'BorderStyle.BorderTop')?.result).toEqual(double(84));
    expect(bindingResult(state, at('0.0'), 'TextColor')).toEqual({
      result: 'reddish',
      value: undefined,
      problems: ['"reddish" is not a colour'],
    });
  });

  it('keeps the last value and drops the result once the formula fails', () => {
    const state = createLiveState();
    const dashboard = file([text({ Bindings: { Text: formula('[Speed] * 2') } })]);
    frame(dashboard, state, 0);
    const failing = file([text({ Bindings: { Text: formula('[Nope] * 2') } })]);
    frame(failing, state, 20);
    const found = bindingResult(state, at('0'), 'Text');
    expect(found?.result).toBeUndefined();
    expect(found?.value).toBe('84');
    expect(found?.problems).toHaveLength(1);
  });

  it('is null for a binding never computed, or on another screen', () => {
    const state = createLiveState();
    frame(file([text({ Bindings: { Text: formula('1') } })]), state, 0);
    expect(bindingResult(state, at('0'), 'TextColor')).toBeNull();
    expect(bindingResult(state, { ...at('0'), screen: '0' }, 'Text')).toBeNull();
  });
});

describe('refreshStatus', () => {
  it('says there is no limit', () => {
    const state = createLiveState();
    frame(file([text()]), state, 0);
    expect(refreshStatus(state, at('0'))).toEqual({ limited: false, keptBy: null });
  });

  it("names the item's own limit while it keeps the item", () => {
    const state = createLiveState();
    const dashboard = file([text({ MinimumRefreshIntervalMS: 500 })]);
    frame(dashboard, state, 0);
    expect(refreshStatus(state, at('0'))).toEqual({ limited: true, keptBy: null });
    frame(dashboard, state, 100);
    expect(refreshStatus(state, at('0'))).toEqual({ limited: true, keptBy: 'item' });
    frame(dashboard, state, 600);
    expect(refreshStatus(state, at('0'))).toEqual({ limited: true, keptBy: null });
  });

  it('names the outermost limit keeping it: a container, then the screen', () => {
    const state = createLiveState();
    const inContainer = file([
      layer([text({ RenderingSkip: 5 })], { MinimumRefreshIntervalMS: 500 }),
    ]);
    frame(inContainer, state, 0);
    frame(inContainer, state, 100);
    expect(refreshStatus(state, at('0.0'))).toEqual({ limited: true, keptBy: 'container' });

    const onScreen = createLiveState();
    const limitedScreen = file([text()], { MinimumRefreshIntervalMS: 500 });
    frame(limitedScreen, onScreen, 0);
    frame(limitedScreen, onScreen, 100);
    expect(refreshStatus(onScreen, at('0'))).toEqual({ limited: true, keptBy: 'screen' });
  });
});
