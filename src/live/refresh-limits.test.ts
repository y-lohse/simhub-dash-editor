import { describe, expect, it } from 'vitest';
import { int32, type FormulaValue } from '../formula/values';
import type {
  Binding,
  DashboardFile,
  DashboardVariable,
  GroupItem,
  Item,
  Layer,
  Screen,
  TextItem,
  WidgetItem,
} from '../model/dashboard';
import { computeScreen, type LiveScreen } from './compute-screen';
import { createLiveState, type LiveState } from './live-state';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

function formula(Expression: string): Binding {
  return { kind: 'Formula', props: { Mode: 2, Formula: { Expression } } };
}

/** A text showing the `Speed` input unless `props` say otherwise. */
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
      Bindings: { Text: formula('[Speed]') },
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

function dashboardFile(
  fileName: string,
  items: Item[],
  screen: Partial<Screen> = {},
  variables: DashboardVariable[] = [],
): DashboardFile {
  return {
    fileName,
    dashboard: {
      BaseWidth: 800,
      BaseHeight: 480,
      Variables: { DashboardVariables: variables },
      Screens: [{ Name: 'Main', Items: items, ...screen }],
    },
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

/**
 * The computed `Text` of the item at `path` on frames at the given times, where `Speed` is the
 * frame's number (1, 2, 3, …).
 */
function textsAt(
  file: DashboardFile,
  times: number[],
  path: number[] = [0],
  widgets: DashboardFile[] = [],
): unknown[] {
  const state = createLiveState();
  return times.map(
    (nowMs, i) =>
      propsAt(
        frame(file, nowMs, { state, widgets, inputs: { Speed: int32(i + 1) } }).items,
        ...path,
      )['Text'],
  );
}

describe('MinimumRefreshIntervalMS', () => {
  it('keeps an item’s value between updates and updates it once the interval has passed', () => {
    const file = dashboardFile('Test.djson', [text({ MinimumRefreshIntervalMS: 500 })]);
    expect(textsAt(file, [0, 16, 499, 500, 999.9, 1000])).toEqual(['1', '1', '1', '4', '4', '6']);
  });

  it('counts the interval from the item’s last update, not from a fixed schedule', () => {
    const file = dashboardFile('Test.djson', [text({ MinimumRefreshIntervalMS: 500 })]);
    expect(textsAt(file, [300, 799, 800, 1150, 1299, 1300])).toEqual([
      '1',
      '1',
      '3',
      '3',
      '3',
      '6',
    ]);
    expect(textsAt(file, [0, 650, 1000, 1149, 1150])).toEqual(['1', '2', '2', '2', '5']);
  });

  it('uses the interval as computed by a binding on it', () => {
    const file = dashboardFile('Test.djson', [
      text({
        MinimumRefreshIntervalMS: 0,
        Bindings: { Text: formula('[Speed]'), MinimumRefreshIntervalMS: formula('500') },
      }),
    ]);
    expect(textsAt(file, [0, 100, 500])).toEqual(['1', '1', '3']);
  });

  it('changes nothing when it is 0, negative or missing', () => {
    for (const limit of [0, -500, undefined]) {
      const file = dashboardFile('Test.djson', [
        text({ MinimumRefreshIntervalMS: limit, RenderingSkip: limit }),
      ]);
      expect(textsAt(file, [0, 1, 2])).toEqual(['1', '2', '3']);
    }
  });

  it('does not compute the item’s bindings in between, so their memory does not advance', () => {
    const file = dashboardFile('Test.djson', [
      text({
        MinimumRefreshIntervalMS: 500,
        Bindings: { Text: formula('changed(1000, [Speed])') },
      }),
    ]);
    const state = createLiveState();
    const at = (nowMs: number, speed: number) =>
      propsAt(frame(file, nowMs, { state, inputs: { Speed: int32(speed) } }).items, 0)['Text'];
    expect(at(0, 1)).toBe('False');
    // Seen while computed, the change to 2 and back would make changed() true until 1200.
    expect(at(100, 2)).toBe('False');
    expect(at(200, 1)).toBe('False');
    expect(at(500, 1)).toBe('False');
  });

  it('keeps a hidden item hidden until its next update', () => {
    const file = dashboardFile('Test.djson', [
      text({ MinimumRefreshIntervalMS: 500, Bindings: { Visible: formula('[Shown]') } }),
    ]);
    const state = createLiveState();
    const visibleAt = (nowMs: number, shown: boolean) =>
      propsAt(frame(file, nowMs, { state, inputs: { Shown: shown } }).items, 0)['Visible'];
    expect(visibleAt(0, false)).toBe(false);
    expect(visibleAt(499, true)).toBe(false);
    expect(visibleAt(500, true)).toBe(true);
  });

  it('keeps the children of a layer or group with an interval, whatever their own limits', () => {
    const file = dashboardFile('Test.djson', [
      layer({ MinimumRefreshIntervalMS: 500, Childrens: [text()] }),
      group({ MinimumRefreshIntervalMS: 500, Childrens: [text()] }),
    ]);
    expect(textsAt(file, [0, 499, 500], [0, 0])).toEqual(['1', '1', '3']);
    expect(textsAt(file, [0, 499, 500], [1, 0])).toEqual(['1', '1', '3']);
  });

  it('applies a child’s own interval from its last update when its container updates', () => {
    const file = dashboardFile('Test.djson', [
      layer({
        MinimumRefreshIntervalMS: 100,
        Childrens: [text({ MinimumRefreshIntervalMS: 500 })],
      }),
    ]);
    // The layer updates at 0, 100, 499 and 600; the text at 0 and 600.
    expect(textsAt(file, [0, 100, 499, 600], [0, 0])).toEqual(['1', '1', '1', '4']);
  });

  it('keeps the screen a widget with an interval shows, and the variables it passes', () => {
    const inner = dashboardFile('Inner.djson', [
      text({ Bindings: { Text: formula('[variable.Value]') } }),
      text({ Bindings: { Text: formula('[variable.Changed]') } }),
      text(),
    ]);
    const passed = (VariableName: string, Expression: string): DashboardVariable => ({
      VariableName,
      ValueExpression: { Expression },
    });
    const file = dashboardFile('Test.djson', [
      widget({
        MinimumRefreshIntervalMS: 500,
        Variables: {
          DashboardVariables: [
            passed('Value', '[Speed]'),
            passed('Changed', 'changed(1000, [Speed])'),
          ],
        },
      }),
    ]);
    const state = createLiveState();
    const shown = (nowMs: number, speed: number) =>
      frame(file, nowMs, { state, widgets: [inner], inputs: { Speed: int32(speed) } }).widgets.get(
        '0',
      )?.screen.Items ?? [];
    const first = shown(0, 1);
    expect(propsAt(first, 0)['Text']).toBe('1');
    expect(propsAt(first, 2)['Text']).toBe('1');
    expect(shown(100, 2)).toBe(first);
    expect(shown(200, 1)).toBe(first);
    const updated = shown(500, 1);
    expect(propsAt(updated, 0)['Text']).toBe('1');
    // Computed in between, changed() would have seen 1 → 2 → 1 and be true until 1200.
    expect(propsAt(updated, 1)['Text']).toBe('False');
    expect(propsAt(shown(1000, 5), 0)['Text']).toBe('5');
  });

  it('keeps the variables of a widget with an interval, and their problems', () => {
    const inner = dashboardFile(
      'Inner.djson',
      [text({ Bindings: { Text: formula('[variable.Count]') } })],
      {},
      [
        {
          VariableName: 'Count',
          ValueExpression: { Expression: 'if(isnull([variable.Count]), 0, [variable.Count]) + 1' },
        },
        { VariableName: 'Broken', ValueExpression: { Expression: '[variable.Nope]' } },
      ],
    );
    const file = dashboardFile('Test.djson', [widget({ MinimumRefreshIntervalMS: 500 })]);
    const state = createLiveState();
    const at = (nowMs: number) => frame(file, nowMs, { state, widgets: [inner] });
    const countAt = (nowMs: number) =>
      propsAt(at(nowMs).widgets.get('0')?.screen.Items ?? [], 0)['Text'];
    const first = at(0);
    const kept = at(100);
    expect(kept.variables.problems).toEqual(first.variables.problems);
    expect(kept.variables.problems).not.toHaveLength(0);
    expect([countAt(200), countAt(500), countAt(600), countAt(1000)]).toEqual(['1', '2', '2', '3']);
  });

  it('lists a failing binding’s problems on the frames that keep its item', () => {
    const file = dashboardFile('Test.djson', [
      text({ MinimumRefreshIntervalMS: 500, Bindings: { Text: formula('[Speed] +') } }),
    ]);
    const state = createLiveState();
    const first = frame(file, 0, { state });
    expect(first.problems).toHaveLength(1);
    expect(frame(file, 100, { state }).problems).toEqual(first.problems);
  });
});

describe('RenderingSkip', () => {
  it('skips that many frames after each update: 2 updates on frames 1, 4, 7', () => {
    const file = dashboardFile('Test.djson', [text({ RenderingSkip: 2 })]);
    expect(textsAt(file, [0, 16, 32, 48, 64, 80, 96])).toEqual(['1', '1', '1', '4', '4', '4', '7']);
  });

  it('updates every other frame with 1, whatever the time between frames', () => {
    const file = dashboardFile('Test.djson', [text({ RenderingSkip: 1 })]);
    expect(textsAt(file, [0, 5000, 5001, 5002])).toEqual(['1', '1', '3', '3']);
  });

  it('follows the interval alone when both are set', () => {
    const file = dashboardFile('Test.djson', [
      text({ RenderingSkip: 1, MinimumRefreshIntervalMS: 100 }),
    ]);
    // Frame 3 would be due by frames but not by time; frame 4 is due by time.
    expect(textsAt(file, [0, 16, 32, 100])).toEqual(['1', '1', '1', '4']);
    // Frame 2 is due by time, so it updates although RenderingSkip would skip it.
    expect(textsAt(file, [0, 200, 216])).toEqual(['1', '2', '2']);
  });

  it('counts only the frames in which its container updates', () => {
    const file = dashboardFile('Test.djson', [
      layer({ RenderingSkip: 1, Childrens: [text({ RenderingSkip: 1 })] }),
    ]);
    // The layer updates on frames 1, 3, 5, 7; the text on every other one of those.
    expect(textsAt(file, [0, 1, 2, 3, 4, 5, 6], [0, 0])).toEqual([
      '1',
      '1',
      '1',
      '1',
      '5',
      '5',
      '5',
    ]);
  });
});

describe('screen limits', () => {
  it('keeps every item of a screen with an interval and still computes the variables', () => {
    const file = dashboardFile(
      'Test.djson',
      [text(), text({ Bindings: { Text: formula('[variable.Speed]') } })],
      { MinimumRefreshIntervalMS: 500 },
      [{ VariableName: 'Speed', ValueExpression: { Expression: '[Speed]' } }],
    );
    const state = createLiveState();
    const at = (nowMs: number, speed: number) =>
      frame(file, nowMs, { state, inputs: { Speed: int32(speed) } });
    const first = at(0, 1);
    const kept = at(499, 2);
    expect(kept.screen).toBe(first.screen);
    expect(kept.variables.values.get('Speed')).toEqual(int32(2));
    const updated = at(500, 3);
    expect(propsAt(updated.items, 0)['Text']).toBe('3');
    expect(propsAt(updated.items, 1)['Text']).toBe('3');
  });

  it('skips frames on a screen with RenderingSkip', () => {
    const file = dashboardFile('Test.djson', [text()], { RenderingSkip: 1 });
    expect(textsAt(file, [0, 1, 2, 3])).toEqual(['1', '1', '3', '3']);
  });

  it('applies the limits of the screen a widget shows', () => {
    const inner = dashboardFile('Inner.djson', [text()], { MinimumRefreshIntervalMS: 500 });
    const file = dashboardFile('Test.djson', [widget({})]);
    const state = createLiveState();
    const shownText = (nowMs: number, speed: number) =>
      propsAt(
        frame(file, nowMs, {
          state,
          widgets: [inner],
          inputs: { Speed: int32(speed) },
        }).widgets.get('0')?.screen.Items ?? [],
        0,
      )['Text'];
    expect([shownText(0, 1), shownText(499, 2), shownText(500, 3)]).toEqual(['1', '1', '3']);
  });

  it('changes nothing with the 0 limits Revision Endurance’s screens write', () => {
    const file = dashboardFile('Test.djson', [text()], {
      RenderingSkip: 0,
      MinimumRefreshIntervalMS: 0,
    });
    expect(textsAt(file, [0, 1, 2])).toEqual(['1', '2', '3']);
  });
});

describe('refresh limits and blinking', () => {
  it('blinks a kept item, and the children of a kept container, on the frame clock', () => {
    const blinking = { BlinkEnabled: true, BlinkDelay: 100 };
    const file = dashboardFile('Test.djson', [
      text({ ...blinking, MinimumRefreshIntervalMS: 1000 }),
      group({ MinimumRefreshIntervalMS: 1000, Childrens: [text(blinking)] }),
    ]);
    const state = createLiveState();
    const opacities = [0, 100, 200, 300].map((nowMs) => {
      const { items } = frame(file, nowMs, { state });
      return [propsAt(items, 0)['Opacity'], propsAt(items, 1, 0)['Opacity']];
    });
    expect(opacities).toEqual([
      [undefined, undefined],
      [0, 0],
      [undefined, undefined],
      [0, 0],
    ]);
  });
});

describe('reusing results within refresh limits', () => {
  it('returns the identical screen while every item keeps its value', () => {
    const file = dashboardFile('Test.djson', [
      text({ MinimumRefreshIntervalMS: 500 }),
      group({ RenderingSkip: 10, Childrens: [text()] }),
    ]);
    const state = createLiveState();
    const first = frame(file, 0, { state, inputs: { Speed: int32(1) } });
    const kept = frame(file, 16, { state, inputs: { Speed: int32(2) } });
    expect(kept.screen).toBe(first.screen);
    const updated = frame(file, 500, { state, inputs: { Speed: int32(2) } });
    expect(updated.screen).not.toBe(first.screen);
    expect(updated.items[1]).toBe(first.items[1]);
  });
});
