// What the live state keeps, and must not keep, when the dashboard is edited between two frames.
import { describe, expect, it } from 'vitest';
import { int32, type FormulaValue } from '../formula/values';
import type {
  Binding,
  DashboardPackage,
  DashboardVariable,
  Item,
  Screen,
  TextItem,
  WidgetItem,
} from '../model/dashboard';
import { renameItem, renameScreen, updateItem, updateScreen } from '../model/edit-dashboard';
import { computeDashboardFrame, type DashboardFrame } from './compute-frame';
import { createLiveState } from './live-state';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';
const HOLD = { MinimumRefreshIntervalMS: 10_000 };

const formula = (Expression: string): Binding => ({
  kind: 'Formula',
  props: { Mode: 2, Formula: { Expression } },
});

const text = (props: Partial<TextItem['props']> = {}): TextItem => ({
  kind: 'TextItem',
  props: { $type: `${MODELS}.TextItem, SimHub.Plugins`, Name: 'text', Text: 'written', ...props },
});

const showing = (expression: string, props: Partial<TextItem['props']> = {}) =>
  text({ Bindings: { Text: formula(expression) }, ...props });

const layer = (Childrens: Item[], props = {}): Item => ({
  kind: 'Layer',
  props: { $type: `${MODELS}.Layer, SimHub.Plugins`, Name: 'layer', Childrens, ...props },
});

const group = (Childrens: Item[], props = {}): Item => ({
  kind: 'GroupItem',
  props: { $type: `${MODELS}.GroupItem, SimHub.Plugins`, Name: 'group', Childrens, ...props },
});

const widget = (props: Partial<WidgetItem['props']> = {}): Item => ({
  kind: 'WidgetItem',
  props: {
    $type: `${MODELS}.WidgetItem, SimHub.Plugins`,
    Name: 'widget',
    FileName: 'Inner.djson',
    ...props,
  },
});

interface Content {
  items: Item[];
  screen?: Partial<Screen>;
  variables?: DashboardVariable[];
}

const file = (fileName: string, screens: Content[]) => ({
  fileName,
  dashboard: {
    Variables: { DashboardVariables: screens.flatMap(({ variables = [] }) => variables) },
    Screens: screens.map(({ items, screen }, i) => ({
      Name: `Screen ${String(i)}`,
      InGameScreen: true,
      Items: items,
      ...screen,
    })),
  },
  metadata: null,
  images: null,
});

const dashboard = (main: Content[], ...inner: Content[]): DashboardPackage => ({
  folderName: 'Main',
  main: file('Main.djson', main),
  widgets: [file('Inner.djson', inner)],
  fonts: [],
  otherFiles: [],
});

/** Plays frames of whatever version of the dashboard it is given, on one live state. */
function player() {
  const state = createLiveState();
  return (
    { main, widgets }: DashboardPackage,
    nowMs: number,
    inputs: Record<string, FormulaValue> = {},
  ): DashboardFrame =>
    computeDashboardFrame(
      main,
      widgets,
      'driving',
      null,
      {
        inputs: new Map(
          Object.entries(inputs).map(([name, value]) => [`DataCorePlugin.GameData.${name}`, value]),
        ),
        field: [],
        hardware: new Map(),
      },
      { nowMs, random: () => 0 },
      state,
    );
}

function propsAt(
  items: readonly Item[] | undefined,
  index: number,
  ...rest: number[]
): Record<string, unknown> {
  const item = items?.[index];
  if (item === undefined) throw new Error('The test names an item that is not there');
  const [next, ...deeper] = rest;
  if (next === undefined) return { ...item.props };
  const children =
    item.kind === 'Layer' || item.kind === 'GroupItem' ? item.props.Childrens : undefined;
  return propsAt(children, next, ...deeper);
}

const shown = (frame: DashboardFrame, index: number, ...rest: number[]) =>
  propsAt(frame.live?.screen.Items, index, ...rest);
const inWidget = (frame: DashboardFrame, instance: string) =>
  propsAt(frame.live?.widgets.get(instance)?.screen.Items, 0);

/** Sets written keys of an item, whatever its kind. */
const write =
  (values: object) =>
  <I extends Item>(item: I): I => ({ ...item, props: { ...item.props, ...values } });

const rpms = (value: number) => ({ Rpms: int32(value) });

describe('what an edit keeps', () => {
  it('lets a counting variable go on from its value', () => {
    const Expression = 'if(isnull([variable.N]), 0, [variable.N]) + 1';
    const N = { VariableName: 'N', ValueExpression: { Expression } };
    const before = dashboard([{ items: [showing('[variable.N]')], variables: [N] }]);
    const play = player();
    play(before, 0);
    expect(shown(play(before, 16), 0)['Text']).toBe('2');
    const after = renameItem(before, 'Main.djson', 0, '0', 'renamed');
    expect(shown(play(after, 32), 0)).toMatchObject({ Name: 'renamed', Text: '3' });
  });

  it('keeps the memory of changed(), in the edited item, its sibling and a widget', () => {
    const watching = () => showing('changed(1000, [Rpms])');
    const before = dashboard([{ items: [watching(), watching(), widget()] }], {
      items: [watching()],
    });
    const play = player();
    play(before, 0, rpms(1));
    play(before, 100, rpms(2));
    const after = renameItem(
      renameItem(before, 'Main.djson', 0, '0', 'renamed'),
      'Inner.djson',
      0,
      '0',
      'renamed',
    );
    // The change at 100 is seen until 1100.
    for (const [nowMs, value] of [
      [1000, 'True'],
      [1100, 'False'],
    ] as const) {
      const frame = play(after, nowMs, rpms(2));
      expect(shown(frame, 0)['Text']).toBe(value);
      expect(shown(frame, 1)['Text']).toBe(value);
      expect(inWidget(frame, '2')['Text']).toBe(value);
    }
  });

  it('keeps the automatic screen choice', () => {
    const enabledBy = (Expression: string) => ({ ScreenEnabledExpression: { Expression } });
    const before = dashboard([
      { items: [text()], screen: enabledBy('[Rpms]') },
      { items: [text()], screen: enabledBy('1') },
    ]);
    const play = player();
    expect(play(before, 0, rpms(0)).choice.screenIndex).toBe(1);
    const after = renameScreen(before, 'Main.djson', 1, 'renamed');
    // Both screens are on now: the choice stays, while a fresh state takes the first.
    expect(play(after, 16, rpms(1)).choice.screenIndex).toBe(1);
    expect(player()(after, 16, rpms(1)).choice.screenIndex).toBe(0);
  });

  it('returns the same computed objects for the items it did not touch', () => {
    const before = dashboard([{ items: [showing("'a'"), showing("'b'")] }]);
    const play = player();
    const first = play(before, 0).live?.screen.Items;
    const next = play(renameItem(before, 'Main.djson', 0, '0', 'renamed'), 16).live?.screen.Items;
    expect(next?.[0]).not.toBe(first?.[0]);
    expect(next?.[1]).toBe(first?.[1]);
  });

  it('leaves the refresh limit of an item it did not touch running', () => {
    const before = dashboard([{ items: [text(), showing('[Rpms]', HOLD)] }], { items: [text()] });
    const play = player();
    play(before, 0, rpms(1));
    const after = renameItem(before, 'Main.djson', 0, '0', 'renamed');
    expect(shown(play(after, 16, rpms(2)), 1)['Text']).toBe('1');
    const widgetEdit = renameItem(after, 'Inner.djson', 0, '0', 'renamed');
    expect(shown(play(widgetEdit, 32, rpms(3)), 1)['Text']).toBe('1');
  });

  it('keeps the value of an EvaluateOnlyOnce variable and the page a widget froze on', () => {
    const once = (VariableName: string): DashboardVariable => ({
      VariableName,
      EvaluateOnlyOnce: true,
      ValueExpression: { Expression: '[Rpms]' },
    });
    const before = dashboard(
      [
        {
          items: [
            showing('[variable.Own]'),
            widget({
              FreezePageChanges: true,
              Bindings: { InitialScreenIndex: formula('[Rpms]') },
              Variables: { DashboardVariables: [once('Passed')] },
            }),
          ],
          variables: [once('Own')],
        },
      ],
      { items: [showing('[variable.Passed]')] },
      { items: [text()] },
    );
    const play = player();
    play(before, 0, rpms(0));
    const frame = play(renameItem(before, 'Main.djson', 0, '1', 'renamed'), 16, rpms(1));
    expect(shown(frame, 0)['Text']).toBe('0');
    expect(frame.live?.widgets.get('1')?.screenIndex).toBe(0);
    expect(inWidget(frame, '1')['Text']).toBe('0');
  });
});

describe('what an edit shows at once', () => {
  it('shows the new name of a screen in activescreenname()', () => {
    const before = dashboard([{ items: [showing('activescreenname()')] }]);
    const play = player();
    expect(shown(play(before, 0), 0)['Text']).toBe('Screen 0');
    const after = renameScreen(before, 'Main.djson', 0, 'Stint');
    expect(shown(play(after, 16), 0)['Text']).toBe('Stint');
  });

  it.each<[string, DashboardPackage, string, [number, ...number[]]]>([
    ['an item', dashboard([{ items: [text(HOLD)] }]), '0', [0]],
    ['a layer', dashboard([{ items: [layer([text()], HOLD)] }]), '0.0', [0, 0]],
    ['a group', dashboard([{ items: [group([text()], HOLD)] }]), '0.0', [0, 0]],
    ['a screen', dashboard([{ items: [text()], screen: HOLD }]), '0', [0]],
  ])(
    'shows a written value and a formula inside the refresh limit of %s',
    (_, before, path, at) => {
      const play = player();
      play(before, 0);
      const written = updateItem(before, 'Main.djson', 0, path, write({ Text: 'new' }));
      expect(shown(play(written, 16), ...at)['Text']).toBe('new');
      const bindings = { Bindings: { Text: formula("'bound'") } };
      const bound = updateItem(written, 'Main.djson', 0, path, write(bindings));
      expect(shown(play(bound, 32), ...at)['Text']).toBe('bound');
    },
  );

  it('applies a removed refresh limit at once', () => {
    const before = dashboard([{ items: [showing('[Rpms]', HOLD)], screen: HOLD }]);
    const play = player();
    play(before, 0, rpms(1));
    const noLimit = { MinimumRefreshIntervalMS: 0 };
    const after = updateScreen(
      updateItem(before, 'Main.djson', 0, '0', write(noLimit)),
      'Main.djson',
      0,
      (screen) => ({ ...screen, ...noLimit }),
    );
    expect(shown(play(after, 16, rpms(2)), 0)['Text']).toBe('2');
    expect(shown(play(after, 32, rpms(3)), 0)['Text']).toBe('3');
  });

  it.each([
    ['a widget', widget(HOLD), '0'],
    ['a layer holding the widget', layer([widget()], HOLD), '0.0'],
  ])('shows an edit of a widget file inside the refresh limit of %s', (_, item, instance) => {
    const before = dashboard([{ items: [item] }], { items: [text()] });
    const play = player();
    play(before, 0);
    const values = { Text: 'new', Bindings: { Left: formula('7') } };
    const after = updateItem(before, 'Inner.djson', 0, '0', write(values));
    expect(inWidget(play(after, 16), instance)).toMatchObject({ Text: 'new', Left: 7 });
  });

  it('shows an edit in every copy of a repeated layer', () => {
    const before = dashboard([{ items: [layer([showing("'a'")], { Repetitions: 1, ...HOLD })] }]);
    const play = player();
    play(before, 0);
    const bindings = { Name: 'renamed', Bindings: { Text: formula("'b'") } };
    const edited = updateItem(before, 'Main.djson', 0, '0.0', write(bindings));
    const copy = play(edited, 16).live?.layerCopies.get('0@2');
    expect(propsAt(copy, 0)).toMatchObject({ Name: 'renamed', Text: 'b' });
    const more = updateItem(edited, 'Main.djson', 0, '0', write({ Repetitions: 2 }));
    const added = play(more, 32).live?.layerCopies.get('0@3');
    expect(propsAt(added, 0)['Text']).toBe('b');
  });

  it('shows an edit of a child its group lays out', () => {
    const box = { Left: 0, Top: 0, Width: 10, Height: 10 };
    const stack = group([text(box), text(box)], { ...box, Height: 100, ChildsPositioning: 1 });
    const before = dashboard([{ items: [stack] }]);
    const play = player();
    expect(shown(play(before, 0), 0, 1)['Top']).toBe(10);
    const values = { Text: 'new', Height: 30 };
    const frame = play(updateItem(before, 'Main.djson', 0, '0.0', write(values)), 16);
    expect(shown(frame, 0, 0)['Text']).toBe('new');
    expect(shown(frame, 0, 1)['Top']).toBe(30);
  });

  it('lets a new written value replace what a failing binding kept', () => {
    const before = dashboard([
      {
        items: [
          text({
            Left: 1,
            Bindings: { Left: formula('[Rpms]') },
            BorderStyle: { BorderTop: 1, Bindings: { BorderTop: formula('[Rpms]') } },
          }),
        ],
      },
    ]);
    const play = player();
    const failing = { Rpms: 'not a number' };
    play(before, 0, rpms(5));
    const renamed = renameItem(before, 'Main.djson', 0, '0', 'renamed');
    const kept = shown(play(renamed, 16, failing), 0);
    expect(kept).toMatchObject({ Left: 5, BorderStyle: { BorderTop: 5 } });

    const after = updateItem(renamed, 'Main.djson', 0, '0', (item) =>
      item.kind === 'TextItem'
        ? write({ Left: 9, BorderStyle: { ...item.props.BorderStyle, BorderTop: 9 } })(item)
        : item,
    );
    const written = shown(play(after, 32, failing), 0);
    expect(written).toMatchObject({ Left: 9, BorderStyle: { BorderTop: 9 } });
    expect(shown(play(after, 48, rpms(6)), 0)['Left']).toBe(6);
  });

  it('computes an EvaluateOnlyOnce variable again when its formula changes', () => {
    const variable = (Expression: string): DashboardVariable => ({
      VariableName: 'Label',
      EvaluateOnlyOnce: true,
      ValueExpression: { Expression },
    });
    const passing = (expression: string) =>
      widget({ Variables: { DashboardVariables: [variable(expression)] } });
    const before = dashboard(
      [{ items: [passing("'old'"), showing('[variable.Label]')], variables: [variable("'old'")] }],
      { items: [showing('[variable.Label]')] },
    );
    const play = player();
    expect(inWidget(play(before, 0), '0')['Text']).toBe('old');
    const passed = updateItem(before, 'Main.djson', 0, '0', () => passing("'new'"));
    const after = {
      ...passed,
      main: {
        ...passed.main,
        dashboard: {
          ...passed.main.dashboard,
          Variables: { DashboardVariables: [variable("'new'")] },
        },
      },
    };
    const frame = play(after, 16);
    expect(inWidget(frame, '0')['Text']).toBe('new');
    expect(shown(frame, 1)['Text']).toBe('new');
  });

  it('moves a widget frozen on a page when the page written for it changes', () => {
    const before = dashboard(
      [{ items: [widget({ FreezePageChanges: true, InitialScreenIndex: 0 })] }],
      { items: [text()] },
      { items: [text()] },
    );
    const play = player();
    expect(play(before, 0).live?.widgets.get('0')?.screenIndex).toBe(0);
    const after = updateItem(before, 'Main.djson', 0, '0', write({ InitialScreenIndex: 1 }));
    expect(play(after, 16).live?.widgets.get('0')?.screenIndex).toBe(1);
  });
});
