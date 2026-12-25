import { describe, expect, it } from 'vitest';
import { int32, type FormulaValue } from '../formula/values';
import { itemAtPath } from '../model/containers';
import type { Binding, DashboardFile, DashboardVariable, Item } from '../model/dashboard';
import { asNewItem } from '../model/item-identity';
import { computeDashboardFrame, type DashboardFrame, type ScreenPick } from './compute-frame';
import type { LiveScreen } from './compute-screen';
import { createLiveState } from './live-state';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';
const COUNT = 'isnull([variable.Count], 0) + 1';

const formula = (Expression: string): Binding => ({
  kind: 'Formula',
  props: { Mode: 2, Formula: { Expression } },
});
const bound = (bindings: Record<string, string>) =>
  Object.fromEntries(Object.entries(bindings).map(([key, text]) => [key, formula(text)]));

const showing = (expression: string, props = {}): Item => ({
  kind: 'TextItem',
  props: {
    $type: `${MODELS}.TextItem, SimHub.Plugins`,
    Text: 'written',
    Bindings: bound({ Text: expression }),
    ...props,
  },
});
const layer = (Childrens: Item[], props = {}): Item => ({
  kind: 'Layer',
  props: { $type: `${MODELS}.Layer, SimHub.Plugins`, Childrens, ...props },
});
const group = (Childrens: Item[], props = {}): Item => ({
  kind: 'GroupItem',
  props: { $type: `${MODELS}.GroupItem, SimHub.Plugins`, Childrens, ...props },
});
const button = (Childrens: Item[], props = {}): Item => ({
  kind: 'ButtonItem',
  props: { $type: `${MODELS}.ButtonItem, SimHub.Plugins`, Childrens, ...props },
});

const variable = (VariableName: string, Expression: string): DashboardVariable => ({
  VariableName,
  ValueExpression: { Expression },
  OverrideWithParentDashboardVariableWhenAvailable: true,
});
const widget = (passed: Record<string, string>, props = {}): Item => ({
  kind: 'WidgetItem',
  props: {
    $type: `${MODELS}.WidgetItem, SimHub.Plugins`,
    Name: 'w',
    FileName: 'Inner.djson',
    Variables: {
      DashboardVariables: Object.entries(passed).map(([name, text]) => variable(name, text)),
    },
    ...props,
  },
});

const file = (
  fileName: string,
  screens: Item[][],
  variables: Record<string, string> = {},
): DashboardFile => ({
  fileName,
  dashboard: {
    Screens: screens.map((items, index) => ({
      Name: `${fileName} ${String(index)}`,
      Items: items.map(asNewItem),
    })),
    Variables: {
      DashboardVariables: Object.entries(variables).map(([name, text]) => variable(name, text)),
    },
  },
  metadata: null,
  images: null,
});

interface Opened {
  path: string;
  file: DashboardFile;
  screenIndex?: number;
}

/** Plays frames 16 ms apart on one live state, with a widget opened or none. */
function player(main: DashboardFile, widgets: DashboardFile[], screenIndex = 0) {
  const state = createLiveState();
  let frames = 0;
  const play = (opened: Opened[] = [], rpms: FormulaValue = int32(0)): DashboardFrame => {
    const pick: ScreenPick = {
      file: main,
      screenIndex,
      opened: opened.map((step) => ({ screenIndex: null, ...step })),
    };
    return computeDashboardFrame(
      main,
      widgets,
      'driving',
      pick,
      {
        inputs: new Map([['DataCorePlugin.GameData.Rpms', rpms]]),
        field: [],
        hardware: new Map(),
      },
      { nowMs: frames++ * 16, random: () => 0 },
      state,
    );
  };
  return play;
}

const textIn = (items: readonly Item[] | undefined, path: string): unknown =>
  Reflect.get(itemAtPath(items ?? [], path)?.props ?? {}, 'Text');
const textOf = (live: LiveScreen | null | undefined, path: string) =>
  textIn(live?.screen.Items, path);
const textInWidget = (frame: DashboardFrame, instance: string, path: string) =>
  textIn(frame.live?.widgets.get(instance)?.screen.Items, path);

describe('a widget opened on its own canvas', () => {
  const inner = file(
    'Inner.djson',
    [
      [
        showing('[variable.Value]'),
        showing('[variable.Count]'),
        showing('loopingtimer(1000000)'),
        showing('changed(100, [Rpms])'),
        showing('[variable.Count]', { MinimumRefreshIntervalMS: 40 }),
      ],
    ],
    { Value: "'own'", Count: COUNT },
  );

  it('goes on as in the dashboard when it is opened and left, and so do the other copies', () => {
    const main = file(
      'Main.djson',
      [
        [
          widget({ Value: "'one'" }),
          widget({ Value: "'two'" }, { FileName: 'INNER.DJSON', MinimumRefreshIntervalMS: 30 }),
          showing('[variable.Count]'),
        ],
      ],
      { Count: COUNT },
    );
    const [opening, never] = [player(main, [inner]), player(main, [inner])];
    for (let i = 0; i < 20; i++) {
      const path = i >= 5 && i < 10 ? '0' : i >= 12 && i < 16 ? '1' : null;
      const rpms = int32(i < 7 ? 0 : 1);
      const frame = opening(path === null ? [] : [{ path, file: inner }], rpms);
      const plain = never([], rpms);
      const count = String(i + 1);
      expect(textOf(frame.live, '2')).toBe(count);
      for (const [copy, value] of [
        ['0', 'one'],
        ['1', 'two'],
      ] as const) {
        const expected = plain.live?.widgets.get(copy)?.screen.Items;
        const shown =
          copy === path ? frame.opened?.live.screen : frame.live?.widgets.get(copy)?.screen;
        expect(shown?.Items).toEqual(expected);
        expect(textIn(shown?.Items, '0')).toBe(value);
      }
      const first = path === '0' ? textOf(frame.opened?.live, '1') : textInWidget(frame, '0', '1');
      expect(first).toBe(count);
    }
  });

  it('is found in a group, a button and the original of a repeated layer', () => {
    const inside = (value: string) => widget({ Value: value });
    const main = file('Main.djson', [
      [
        group([showing("''"), inside("'group'")]),
        button([inside("'button'")]),
        layer([inside("'row ' + repeatindex()")], { Repetitions: 2 }),
      ],
    ]);
    const play = player(main, [inner]);
    const value = (path: string) => textOf(play([{ path, file: inner }]).opened?.live, '0');
    expect([value('0.1'), value('1.0'), value('2.0')]).toEqual(['group', 'button', 'row 1']);
  });

  it('is found in another widget, whose variables it is passed', () => {
    const outer = file('Outer.djson', [[], [widget({ Value: "[variable.Value] + '!'" })]], {
      Value: "''",
      Count: COUNT,
    });
    const main = file('Main.djson', [
      [
        widget({ Value: "'deep'" }, { FileName: 'outer.djson', InitialScreenIndex: 1 }),
        widget({ Value: "'other'" }, { FileName: 'Outer.djson', InitialScreenIndex: 1 }),
      ],
    ]);
    const play = player(main, [outer, inner]);
    play();
    const { opened, live } = play([
      { path: '0', file: outer, screenIndex: 1 },
      { path: '0', file: inner },
    ]);
    expect(textOf(opened?.live, '0')).toBe('deep!');
    expect(textOf(opened?.live, '1')).toBe('2');
    expect(opened?.pages).toEqual([1, 0]);
    expect(textIn(live?.widgets.get('1/0')?.screen.Items, '0')).toBe('other!');
    expect(textInWidget(play(), '0/0', '1')).toBe('3');
  });

  it('gives its results as a screen shown by itself', () => {
    const outer = file(
      'Outer.djson',
      [
        [
          showing("format('x'"),
          widget({}, { Name: 'nested' }),
          layer([showing('repeatindex()')], { Repetitions: 1 }),
        ],
      ],
      { Broken: '[variable.Missing]' },
    );
    const failing = file('Inner.djson', [[showing('1 +')]], { Bad: '1 +' });
    const main = file('Main.djson', [
      [widget({}, { FileName: 'Outer.djson' }), widget({}, { FileName: 'Outer.djson' })],
    ]);
    const { opened } = player(main, [outer, failing])([{ path: '1', file: outer }]);
    const alone = player(outer, [failing])();
    expect(opened?.live).toEqual(alone.live);
    expect(opened?.live.problems.map((problem) => problem.widget)).toEqual([
      undefined,
      'Outer.djson › Outer.djson 0 › WidgetItem "nested"',
    ]);
  });

  it('is computed while it is hidden, and nothing beside it is', () => {
    const main = file('Main.djson', [
      [
        widget({ Value: "'hidden'" }, { Bindings: bound({ Visible: '0' }) }),
        layer([showing('loopingtimer(1000000)'), group([widget({ Value: "'inside'" })])], {
          Repetitions: 1,
          Bindings: bound({ Visible: '[Rpms]' }),
        }),
      ],
    ]);
    const play = player(main, [inner]);
    expect(play().live?.widgets.size).toBe(0);
    const first = play([{ path: '0', file: inner }]);
    expect(textOf(first.opened?.live, '0')).toBe('hidden');
    expect(first.opened?.hidden).toBe(true);
    expect(first.live?.screen.Items?.[0]?.props).toMatchObject({ Visible: false });
    const second = play([{ path: '1.1.0', file: inner }]);
    expect(textOf(second.opened?.live, '0')).toBe('inside');
    expect(second.opened?.hidden).toBe(true);
    // Its neighbour's timer starts only now that the layer shows.
    expect(textOf(play([], int32(1)).live, '1.0')).toBe('0');
    expect(play([{ path: '1.1.0', file: inner }], int32(1)).opened?.hidden).toBe(false);
  });

  it('stays on its file and follows its screen, both given by formulas', () => {
    const pages = file(
      'Pages.djson',
      [[showing('activescreenname()')], [showing('activescreenname()')]],
      { Count: COUNT },
    );
    const main = file('Main.djson', [
      [
        widget(
          {},
          {
            FileName: 'Pages.djson',
            Bindings: bound({
              FileName: "if([Rpms] > 1, 'Inner.djson', 'Pages.djson')",
              InitialScreenIndex: '[Rpms]',
            }),
          },
        ),
      ],
    ]);
    const play = player(main, [pages, inner]);
    const open = { path: '0', file: pages };
    expect(play([open]).opened?.screenIndex).toBe(0);
    const followed = play([open], int32(1));
    expect(textOf(followed.opened?.live, '0')).toBe('Pages.djson 1');
    const held = play([{ ...open, screenIndex: 0 }], int32(1));
    expect(textOf(held.opened?.live, '0')).toBe('Pages.djson 0');
    expect(held.opened?.pages).toEqual([1]);
    const other = play([open], int32(2));
    expect(other.opened?.live.variables.values.get('Count')).toEqual(int32(4));
  });

  it('is found on an overlay screen, with the state it has over the shown screen', () => {
    const screens = [[showing("'main'")], [widget({ Value: "'over'" })]];
    const plain = file('Main.djson', screens);
    const [first = {}, overlay = {}] = plain.dashboard.Screens ?? [];
    const main = {
      ...plain,
      dashboard: { ...plain.dashboard, Screens: [first, { ...overlay, IsOverlayLayer: true }] },
    };
    const state = createLiveState();
    const play = (pick: ScreenPick, nowMs: number) =>
      computeDashboardFrame(
        main,
        [inner],
        'driving',
        pick,
        { inputs: new Map(), field: [], hardware: new Map() },
        { nowMs, random: () => 0 },
        state,
      );
    const over = play({ file: main, screenIndex: 0 }, 0).layers.above[0];
    expect(textIn(over?.widgets.get('0')?.screen.Items, '1')).toBe('1');
    const steps = [{ path: '0', file: inner, screenIndex: null }];
    const { opened } = play({ file: main, screenIndex: 1, opened: steps }, 16);
    expect(textOf(opened?.live, '0')).toBe('over');
    expect(textOf(opened?.live, '1')).toBe('2');
  });
});
