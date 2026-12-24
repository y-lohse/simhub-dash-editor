import { describe, expect, it } from 'vitest';
import { int32, type FormulaValue } from '../formula/values';
import type {
  Binding,
  DashboardFile,
  GroupItem,
  Item,
  Layer,
  RectangleItem,
  TextItem,
  WidgetItem,
} from '../model/dashboard';
import { computeScreen, type LiveScreen } from './compute-screen';
import { createLiveState, type LiveState } from './live-state';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

function formula(Expression: string): Binding {
  return { kind: 'Formula', props: { Mode: 2, Formula: { Expression } } };
}

function rectangle(props: Partial<RectangleItem['props']> = {}): RectangleItem {
  return {
    kind: 'RectangleItem',
    props: {
      $type: `${MODELS}.RectangleItem, SimHub.Plugins`,
      Name: 'box',
      Visible: true,
      Left: 0,
      Top: 0,
      Width: 50,
      Height: 20,
      ...props,
    },
  };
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
      Text: 'written',
      ...props,
    },
  };
}

function layer(props: Partial<Layer['props']>): Layer {
  return {
    kind: 'Layer',
    props: { $type: `${MODELS}.Layer, SimHub.Plugins`, Name: 'layer', Visible: true, ...props },
  };
}

function group(props: Partial<GroupItem['props']>): GroupItem {
  return {
    kind: 'GroupItem',
    props: {
      $type: `${MODELS}.GroupItem, SimHub.Plugins`,
      Name: 'group',
      Visible: true,
      Left: 0,
      Top: 0,
      Width: 200,
      Height: 200,
      ...props,
    },
  };
}

function widget(props: Partial<WidgetItem['props']>): WidgetItem {
  return {
    kind: 'WidgetItem',
    props: {
      $type: `${MODELS}.WidgetItem, SimHub.Plugins`,
      Name: 'widget',
      Visible: true,
      Left: 0,
      Top: 0,
      Width: 100,
      Height: 50,
      AutoSize: true,
      FileName: 'Inner.djson',
      InitialScreenIndex: 0,
      ...props,
    },
  };
}

function dashboardFile(fileName: string, items: Item[]): DashboardFile {
  return {
    fileName,
    dashboard: { BaseWidth: 800, BaseHeight: 480, Screens: [{ Name: 'Main', Items: items }] },
    metadata: null,
    images: null,
  };
}

interface FrameOptions {
  inputs?: Record<string, FormulaValue>;
  state?: LiveState;
  widgets?: DashboardFile[];
}

function frame(
  file: DashboardFile,
  nowMs: number,
  { inputs = {}, state = createLiveState(), widgets = [] }: FrameOptions = {},
): LiveScreen & { items: Item[] } {
  const screen = file.dashboard.Screens?.[0];
  if (screen === undefined) throw new Error('The test file has no screen');
  const result = computeScreen(
    file,
    screen,
    widgets,
    {
      inputs: new Map(
        Object.entries(inputs).map(([name, value]) => [`DataCorePlugin.GameData.${name}`, value]),
      ),
      field: [],
      hardware: new Map(),
    },
    { nowMs, random: () => 0 },
    state,
    'driving',
  );
  return { ...result, items: result.screen.Items ?? [] };
}

/** The props of the computed item at `index` (then child indices), whatever its kind. */
function propsAt(items: Item[], ...path: number[]): Record<string, unknown> {
  let item: Item | undefined;
  let list: Item[] | undefined = items;
  for (const index of path) {
    item = list?.[index];
    list = item && (item.kind === 'Layer' || item.kind === 'GroupItem') ? item.props.Childrens : [];
  }
  if (!item) throw new Error(`No item at ${path.join('.')}`);
  return { ...item.props };
}

/** Whether the first item of the screen is drawn at each time: its computed Opacity is not 0. */
function shownAt(file: DashboardFile, times: number[], options: FrameOptions = {}): boolean[] {
  const state = options.state ?? createLiveState();
  return times.map(
    (nowMs) => propsAt(frame(file, nowMs, { ...options, state }).items, 0)['Opacity'] !== 0,
  );
}

describe('blink timing', () => {
  it('shows the item for the first 250 ms half-period and hides it for the next by default', () => {
    const file = dashboardFile('Test.djson', [rectangle({ BlinkEnabled: true })]);
    expect(shownAt(file, [0, 249.9, 250, 499.9, 500, 749.9, 750])).toEqual([
      true,
      true,
      false,
      false,
      true,
      true,
      false,
    ]);
  });

  it('alternates every BlinkDelay milliseconds', () => {
    const file = dashboardFile('Test.djson', [rectangle({ BlinkEnabled: true, BlinkDelay: 800 })]);
    expect(shownAt(file, [0, 799, 800, 1599, 1600])).toEqual([true, true, false, false, true]);
  });

  it('starts with the hidden half when BlinkPhasisInverted is true', () => {
    const file = dashboardFile('Test.djson', [
      rectangle({ BlinkEnabled: true, BlinkPhasisInverted: true }),
    ]);
    expect(shownAt(file, [0, 249, 250, 499, 500])).toEqual([false, false, true, true, false]);
  });

  it('keeps every blinking item on the same clock, whenever it started blinking', () => {
    const file = dashboardFile('Test.djson', [
      rectangle({ Bindings: { BlinkEnabled: formula('[Flash]') } }),
    ]);
    const state = createLiveState();
    frame(file, 0, { state, inputs: { Flash: false } });
    const at300 = frame(file, 300, { state, inputs: { Flash: true } });
    expect(propsAt(at300.items, 0)['Opacity']).toBe(0);
  });

  it('leaves the item alone, with its own Opacity, when it does not blink or is in the on phase', () => {
    const file = dashboardFile('Test.djson', [
      rectangle({ Opacity: 40 }),
      rectangle({ Opacity: 40, BlinkEnabled: true }),
    ]);
    const written = file.dashboard.Screens?.[0]?.Items ?? [];
    const off = frame(file, 250);
    expect(off.items[0]).toBe(written[0]);
    expect(propsAt(off.items, 1)['Opacity']).toBe(0);
    expect(frame(file, 100).items[1]).toBe(written[1]);
  });

  it('does not blink, and lists a problem, with a BlinkDelay of 0 or below', () => {
    const file = dashboardFile('Test.djson', [
      rectangle({ BlinkEnabled: true, BlinkDelay: 0 }),
      rectangle({ Name: 'negative', BlinkEnabled: true, BlinkDelay: -100 }),
    ]);
    const result = frame(file, 250);
    expect(result.screen).toBe(file.dashboard.Screens?.[0]);
    expect(result.problems).toEqual([
      {
        file: 'Test.djson',
        screen: 'Main',
        item: 'RectangleItem "box"',
        property: 'BlinkDelay',
        reason:
          'a BlinkDelay of 0 ms is not a half-period the editor can blink with, so the item does not blink',
      },
      {
        file: 'Test.djson',
        screen: 'Main',
        item: 'RectangleItem "negative"',
        property: 'BlinkDelay',
        reason:
          'a BlinkDelay of -100 ms is not a half-period the editor can blink with, so the item does not blink',
      },
    ]);
  });

  it('neither blinks nor reports a hidden item', () => {
    const file = dashboardFile('Test.djson', [
      rectangle({ Visible: false, BlinkEnabled: true }),
      rectangle({ Bindings: { Visible: formula('false') }, BlinkEnabled: true, BlinkDelay: 0 }),
    ]);
    const result = frame(file, 250);
    expect(propsAt(result.items, 0)['Opacity']).toBeUndefined();
    expect(propsAt(result.items, 1)['Visible']).toBe(false);
    expect(propsAt(result.items, 1)['Opacity']).toBeUndefined();
    expect(result.problems).toEqual([]);
  });
});

describe('blink properties from formulas', () => {
  it('blinks when a formula switches BlinkEnabled on, and stops when it switches it off', () => {
    const file = dashboardFile('Test.djson', [
      rectangle({ BlinkEnabled: false, Bindings: { BlinkEnabled: formula('[Flash]') } }),
      rectangle({ BlinkEnabled: true, Bindings: { BlinkEnabled: formula('[Flash]') } }),
    ]);
    const on = frame(file, 250, { inputs: { Flash: true } });
    expect(propsAt(on.items, 0)['Opacity']).toBe(0);
    expect(propsAt(on.items, 1)['Opacity']).toBe(0);
    const off = frame(file, 250, { inputs: { Flash: false } });
    expect(propsAt(off.items, 0)['Opacity']).toBeUndefined();
    expect(propsAt(off.items, 1)['Opacity']).toBeUndefined();
  });

  it('times the blink with a computed BlinkDelay', () => {
    const file = dashboardFile('Test.djson', [
      rectangle({ BlinkEnabled: true, Bindings: { BlinkDelay: formula('[Delay]') } }),
    ]);
    const options = { inputs: { Delay: int32(400) } };
    expect(shownAt(file, [250, 399, 400, 799, 800], options)).toEqual([
      true,
      true,
      false,
      false,
      true,
    ]);
  });

  it('swaps the phases with a computed BlinkPhasisInverted', () => {
    const file = dashboardFile('Test.djson', [
      rectangle({ BlinkEnabled: true, Bindings: { BlinkPhasisInverted: formula('true') } }),
    ]);
    expect(shownAt(file, [0, 250])).toEqual([false, true]);
  });
});

describe('blinking containers', () => {
  it('hides a blinking layer, children included, and still computes the children', () => {
    const file = dashboardFile('Test.djson', [
      layer({
        BlinkEnabled: true,
        Childrens: [text({ Bindings: { Text: formula('[Speed]') } })],
      }),
    ]);
    const off = frame(file, 250, { inputs: { Speed: int32(42) } });
    expect(propsAt(off.items, 0)['Opacity']).toBe(0);
    expect(propsAt(off.items, 0, 0)).toMatchObject({ Text: '42' });
    expect(propsAt(off.items, 0, 0)['Opacity']).toBeUndefined();
    expect(propsAt(frame(file, 0).items, 0)['Opacity']).toBeUndefined();
  });

  it("keeps a group's layout while a stacked child is in its off phase", () => {
    const file = dashboardFile('Test.djson', [
      group({
        ChildsPositioning: 1,
        Childrens: [
          rectangle({ Name: 'first', Height: 30, BlinkEnabled: true }),
          rectangle({ Name: 'second', Height: 30, Top: 100 }),
        ],
      }),
    ]);
    const off = frame(file, 250);
    expect(propsAt(off.items, 0, 0)['Opacity']).toBe(0);
    expect(propsAt(off.items, 0, 1)['Top']).toBe(30);
  });

  it('hides a blinking widget and still computes the screen it shows', () => {
    const inner = dashboardFile('Inner.djson', [text({ Bindings: { Text: formula('[Speed]') } })]);
    const file = dashboardFile('Test.djson', [widget({ BlinkEnabled: true, BlinkDelay: 100 })]);
    const off = frame(file, 150, { inputs: { Speed: int32(7) }, widgets: [inner] });
    expect(propsAt(off.items, 0)['Opacity']).toBe(0);
    const shown = off.widgets.get('0')?.screen.Items ?? [];
    expect(propsAt(shown, 0)).toMatchObject({ Text: '7' });
    expect(propsAt(shown, 0)['Opacity']).toBeUndefined();
    expect(propsAt(frame(file, 50, { widgets: [inner] }).items, 0)['Opacity']).toBeUndefined();
  });

  it('blinks items inside a widget on the same clock', () => {
    const inner = dashboardFile('Inner.djson', [rectangle({ BlinkEnabled: true })]);
    const file = dashboardFile('Test.djson', [widget({})]);
    const off = frame(file, 250, { widgets: [inner] });
    expect(propsAt(off.widgets.get('0')?.screen.Items ?? [], 0)['Opacity']).toBe(0);
  });
});

describe('reusing results while blinking', () => {
  it('returns the identical screen within one phase and a new one when the phase changes', () => {
    const file = dashboardFile('Test.djson', [
      rectangle({ BlinkEnabled: true }),
      rectangle({ Name: 'steady', Bindings: { Width: formula('60') } }),
    ]);
    const state = createLiveState();
    const first = frame(file, 0, { state }).screen;
    expect(frame(file, 249, { state }).screen).toBe(first);
    const off = frame(file, 250, { state }).screen;
    expect(off).not.toBe(first);
    expect(off.Items?.[1]).toBe(first.Items?.[1]);
    expect(frame(file, 499, { state }).screen).toBe(off);
  });
});
