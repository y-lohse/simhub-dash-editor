import { describe, expect, it } from 'vitest';
import { double, int32, type FormulaValue } from '../formula/values';
import type {
  Binding,
  DashboardFile,
  DashboardVariable,
  Item,
  Layer,
  TextItem,
  WidgetItem,
} from '../model/dashboard';
import { computeScreen, type LiveScreen } from './compute-screen';
import { createLiveState, type LiveState } from './live-state';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

function formula(Expression: string): Binding {
  return { kind: 'Formula', props: { Mode: 2, Formula: { Expression } } };
}

function text(expression: string, Name = 'label'): TextItem {
  return {
    kind: 'TextItem',
    props: {
      $type: `${MODELS}.TextItem, SimHub.Plugins`,
      Name,
      Visible: true,
      Left: 0,
      Top: 0,
      Width: 100,
      Height: 20,
      Text: 'written',
      Bindings: { Text: formula(expression) },
    },
  };
}

function layer(props: Partial<Layer['props']>, ...Childrens: Item[]): Layer {
  return {
    kind: 'Layer',
    props: {
      $type: `${MODELS}.Layer, SimHub.Plugins`,
      Name: 'rows',
      Visible: true,
      ...props,
      Childrens,
    },
  };
}

function widget(passed: DashboardVariable[]): WidgetItem {
  return {
    kind: 'WidgetItem',
    props: {
      $type: `${MODELS}.WidgetItem, SimHub.Plugins`,
      Name: 'cell',
      Visible: true,
      Left: 0,
      Top: 0,
      Width: 100,
      Height: 50,
      AutoSize: true,
      FileName: 'Cell.djson',
      InitialScreenIndex: 0,
      Variables: { DashboardVariables: passed },
    },
  };
}

function file(fileName: string, items: Item[], variables: DashboardVariable[] = []): DashboardFile {
  return {
    fileName,
    dashboard: {
      BaseWidth: 100,
      BaseHeight: 50,
      Variables: { DashboardVariables: variables },
      Screens: [{ Name: 'Main', Items: items }],
    },
    metadata: null,
    images: null,
  };
}

interface FrameOptions {
  inputs?: Record<string, FormulaValue>;
  nowMs?: number;
  state?: LiveState;
  widgets?: DashboardFile[];
}

function frame(
  main: DashboardFile,
  { inputs = {}, nowMs = 0, state = createLiveState(), widgets = [] }: FrameOptions = {},
): LiveScreen {
  const screen = main.dashboard.Screens?.[0];
  if (screen === undefined) throw new Error('The test file has no screen');
  return computeScreen(
    main,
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
}

function textOf(item: Item | undefined): unknown {
  return item?.kind === 'TextItem' ? item.props.Text : undefined;
}

function childrenOf(item: Item | undefined): Item[] {
  return item?.kind === 'Layer' ? (item.props.Childrens ?? []) : [];
}

/** The first child's `Text` in each copy of the layer at `path`: the original, then the extras. */
function copyTexts(result: LiveScreen, path: string, original: Item[]): unknown[] {
  const extras = [...result.layerCopies]
    .filter(([key]) => key.startsWith(`${path}@`) && !key.slice(path.length + 1).includes('.'))
    .map(([, children]) => textOf(children[0]));
  return [textOf(original[0]), ...extras];
}

function variable(VariableName: string, Expression: string): DashboardVariable {
  return {
    VariableName,
    ValueExpression: { Expression },
    EvaluateOnlyOnce: false,
    OverrideWithParentDashboardVariableWhenAvailable: true,
    EvaluateBeforeScreenRoles: false,
  };
}

describe('repeatindex() in a repeated layer', () => {
  it('answers each copy its own number, the original being 1', () => {
    const result = frame(file('Main.djson', [layer({ Repetitions: 2 }, text('repeatindex()'))]));
    const original = childrenOf(result.screen.Items?.[0]);
    expect(textOf(original[0])).toBe('1');
    expect([...result.layerCopies.keys()]).toEqual(['0@2', '0@3']);
    expect(copyTexts(result, '0', original)).toEqual(['1', '2', '3']);
    expect(result.problems).toEqual([]);
  });

  it('reads the enclosing copies’ numbers with a depth, the innermost layer being depth 0', () => {
    const inner = layer(
      { Name: 'cells', Repetitions: 2 },
      text('repeatindex(1) * 10 + repeatindex()'),
    );
    const result = frame(file('Main.djson', [layer({ Repetitions: 1 }, inner)]));
    const outer = childrenOf(result.screen.Items?.[0]);
    expect(copyTexts(result, '0.0', childrenOf(outer[0]))).toEqual(['11', '12', '13']);
    const second = result.layerCopies.get('0@2') ?? [];
    expect(copyTexts(result, '0@2.0', childrenOf(second[0]))).toEqual(['21', '22', '23']);
    expect([...result.layerCopies.keys()].sort()).toEqual([
      '0.0@2',
      '0.0@3',
      '0@2',
      '0@2.0@2',
      '0@2.0@3',
    ]);
  });

  it('passes the enclosing copy’s number through a layer without extra copies', () => {
    const inner = layer({ Name: 'inner', Repetitions: 0 }, text('repeatindex()'));
    const result = frame(file('Main.djson', [layer({ Repetitions: 2 }, inner)]));
    const original = childrenOf(result.screen.Items?.[0]);
    const innerOf = (children: readonly Item[]) => childrenOf(children[0]);
    expect(textOf(innerOf(original)[0])).toBe('1');
    expect(textOf(innerOf(result.layerCopies.get('0@2') ?? [])[0])).toBe('2');
    expect(textOf(innerOf(result.layerCopies.get('0@3') ?? [])[0])).toBe('3');
    expect([...result.layerCopies.keys()]).toEqual(['0@2', '0@3']);
    expect(result.problems).toEqual([]);
  });

  it('counts only layers with extra copies for the depth', () => {
    const cells = layer(
      { Name: 'cells', Repetitions: 1 },
      layer({ Name: 'plain' }, text('repeatindex(1) * 10 + repeatindex()')),
    );
    const result = frame(
      file('Main.djson', [layer({ Repetitions: 1 }, layer({ Name: 'between' }, cells))]),
    );
    const cellsOf = (rows: readonly Item[]) => childrenOf(childrenOf(rows[0])[0]);
    const texts = (rowKey: string, rows: readonly Item[]) => {
      const original = cellsOf(rows);
      const copy = result.layerCopies.get(`${rowKey}.0.0@2`) ?? [];
      return [textOf(childrenOf(original[0])[0]), textOf(childrenOf(copy[0])[0])];
    };
    expect(texts('0', childrenOf(result.screen.Items?.[0]))).toEqual(['11', '12']);
    expect(texts('0@2', result.layerCopies.get('0@2') ?? [])).toEqual(['21', '22']);
    expect(result.problems).toEqual([]);
  });

  it('fails in a layer without extra copies outside every repeated one', () => {
    const result = frame(file('Main.djson', [layer({ Repetitions: 0 }, text('repeatindex()'))]));
    expect(result.problems.map(({ item, reason }) => `${item}: ${reason}`)).toEqual([
      'TextItem "label": formula error: repeatindex: no repeated layer at depth 0',
    ]);
  });

  it('fails outside every layer and past the outermost one, naming the depth', () => {
    const result = frame(
      file('Main.djson', [text('repeatindex()', 'outside'), layer({}, text('repeatindex(1)'))]),
    );
    expect(textOf(result.screen.Items?.[0])).toBe('written');
    expect(result.problems.map(({ item, reason }) => `${item}: ${reason}`)).toEqual([
      'TextItem "outside": formula error: repeatindex: no repeated layer at depth 0',
      'TextItem "label": formula error: repeatindex: no repeated layer at depth 1',
    ]);
  });
});

describe('the number of copies', () => {
  it('follows a formula on Repetitions from frame to frame', () => {
    const main = file('Main.djson', [
      layer(
        { Repetitions: 0, Bindings: { Repetitions: formula('[Count]') } },
        text('repeatindex()'),
      ),
    ]);
    const state = createLiveState();
    const keys = (count: number) => [
      ...frame(main, { inputs: { Count: int32(count) }, state }).layerCopies.keys(),
    ];
    expect(keys(1)).toEqual(['0@2']);
    expect(keys(3)).toEqual(['0@2', '0@3', '0@4']);
    expect(keys(0)).toEqual([]);
  });

  it('computes Repetitions before the other bindings and children', () => {
    const main = file('Main.djson', [
      layer(
        {
          Repetitions: 0,
          RepeatTopOffset: 0,
          Bindings: {
            RepeatTopOffset: formula('[Count] * 10'),
            Repetitions: formula('[Count]'),
          },
        },
        text('repeatindex()'),
      ),
    ]);
    const result = frame(main, { inputs: { Count: int32(2) } });
    const computed = result.screen.Items?.[0];
    expect(computed?.kind === 'Layer' && computed.props.Repetitions).toBe(2);
    expect(computed?.kind === 'Layer' && computed.props.RepeatTopOffset).toBe(20);
    expect([...result.layerCopies.keys()]).toEqual(['0@2', '0@3']);
  });

  it('hides a layer whose computed Repetitions is -1 or less: nothing else is computed', () => {
    const main = file('Main.djson', [
      layer(
        {
          Repetitions: 0,
          Opacity: 100,
          Bindings: { Repetitions: formula('-1'), Opacity: formula('50') },
        },
        text('repeatindex()'),
      ),
    ]);
    const result = frame(main);
    const computed = result.screen.Items?.[0];
    expect(computed?.kind === 'Layer' && computed.props.Opacity).toBe(100);
    expect(textOf(childrenOf(computed)[0])).toBe('written');
    expect(result.layerCopies.size).toBe(0);
  });

  it('computes only the original for a count that is not a whole number', () => {
    const result = frame(file('Main.djson', [layer({ Repetitions: 1.5 }, text('1 + 1'))]));
    expect(textOf(childrenOf(result.screen.Items?.[0])[0])).toBe('2');
    expect(result.layerCopies.size).toBe(0);
  });

  it('stops at the editor’s limit of 256 extra copies', () => {
    const result = frame(file('Main.djson', [layer({ Repetitions: 1000 }, text('repeatindex()'))]));
    expect(result.layerCopies.size).toBe(256);
    expect(textOf(result.layerCopies.get('0@257')?.[0])).toBe('257');
    expect(result.layerCopies.has('0@258')).toBe(false);
  });
});

describe('each copy’s own state', () => {
  it('keeps a memory per copy for time-based functions', () => {
    // Shared memory would see the value change between the copies of one frame.
    const main = file('Main.djson', [
      layer({ Repetitions: 1 }, text('changed(1000, repeatindex() * [Speed])')),
    ]);
    const state = createLiveState();
    frame(main, { inputs: { Speed: double(1) }, nowMs: 0, state });
    const result = frame(main, { inputs: { Speed: double(1) }, nowMs: 100, state });
    expect(copyTexts(result, '0', childrenOf(result.screen.Items?.[0]))).toEqual([
      'False',
      'False',
    ]);
    const changed = frame(main, { inputs: { Speed: double(2) }, nowMs: 200, state });
    expect(copyTexts(changed, '0', childrenOf(changed.screen.Items?.[0]))).toEqual([
      'True',
      'True',
    ]);
  });

  it('keeps each copy’s last good value when its binding fails', () => {
    const child: TextItem = {
      ...text('repeatindex()'),
      props: {
        ...text('repeatindex()').props,
        Bindings: {
          Width: formula("if([Fail] and repeatindex() = 2, 'wide', repeatindex() * 10)"),
        },
      },
    };
    const main = file('Main.djson', [layer({ Repetitions: 2 }, child)]);
    const state = createLiveState();
    frame(main, { inputs: { Fail: false }, state });
    const result = frame(main, { inputs: { Fail: true }, state });
    const widths = [
      childrenOf(result.screen.Items?.[0])[0],
      result.layerCopies.get('0@2')?.[0],
      result.layerCopies.get('0@3')?.[0],
    ].map((item) => (item?.kind === 'TextItem' ? item.props.Width : undefined));
    expect(widths).toEqual([10, 20, 30]);
  });

  it('returns the same objects on an unchanged frame', () => {
    const main = file('Main.djson', [layer({ Repetitions: 2 }, text('repeatindex() + [Speed]'))]);
    const state = createLiveState();
    const first = frame(main, { inputs: { Speed: int32(1) }, state });
    const second = frame(main, { inputs: { Speed: int32(1) }, state, nowMs: 100 });
    expect(second.screen).toBe(first.screen);
    for (const [key, children] of first.layerCopies) {
      expect(second.layerCopies.get(key)?.[0]).toBe(children[0]);
    }
    const third = frame(main, { inputs: { Speed: int32(2) }, state, nowMs: 200 });
    expect(third.screen).not.toBe(first.screen);
    expect(textOf(third.layerCopies.get('0@3')?.[0])).toBe('5');
  });
});

describe('problems inside a copy', () => {
  it('name the copy, outermost layer first', () => {
    const inner = layer(
      { Name: 'cells', Repetitions: 1 },
      text("if(repeatindex() = 2 and repeatindex(1) = 1, [variable.nope], 'ok')"),
    );
    const result = frame(file('Main.djson', [layer({ Repetitions: 1 }, inner)]));
    expect(result.problems).toEqual([
      {
        file: 'Main.djson',
        screen: 'Main',
        item: 'TextItem "label"',
        property: 'Text',
        reason:
          'variable.nope is read but never defined in Main.djson. Add it to the dashboard variables, or check the name.',
        copy: 'Layer "rows" copy 1 › Layer "cells" copy 2',
      },
    ]);
  });

  it('name no copy inside a layer without extra copies', () => {
    const result = frame(file('Main.djson', [layer({}, text('[variable.nope]'))]));
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]?.copy).toBeUndefined();
  });
});

describe('a widget inside a repeated layer', () => {
  const cell = file('Cell.djson', [text('[variable.Index]')], [variable('Index', '0')]);

  it('is computed for the original only, with the copy number passed from the parent', () => {
    const main = file('Main.djson', [
      layer({ Repetitions: 2 }, widget([variable('Index', 'repeatindex()')])),
    ]);
    const result = frame(main, { widgets: [cell] });
    expect([...result.widgets.keys()]).toEqual(['0.0']);
    expect(textOf(result.widgets.get('0.0')?.screen.Items?.[0])).toBe('1');
    expect([...result.layerCopies.keys()]).toEqual(['0@2', '0@3']);
  });

  it('names the copy in the instance of its problems', () => {
    const broken = file('Cell.djson', [text('[variable.nope]')]);
    const main = file('Main.djson', [layer({ Repetitions: 1 }, widget([]))]);
    const result = frame(main, { widgets: [broken] });
    expect(result.problems.map((problem) => problem.widget)).toEqual([
      'Main.djson › Main › Layer "rows" copy 1 › WidgetItem "cell"',
    ]);
  });

  it('does not see the parent’s layers inside the widget file', () => {
    const counting = file('Cell.djson', [text('repeatindex()')]);
    const main = file('Main.djson', [layer({ Repetitions: 1 }, widget([]))]);
    const result = frame(main, { widgets: [counting] });
    expect(textOf(result.widgets.get('0.0')?.screen.Items?.[0])).toBe('written');
    expect(result.problems.map((problem) => problem.reason)).toEqual([
      'formula error: repeatindex: no repeated layer at depth 0',
    ]);
  });

  it('keeps its own state under the original copy’s path', () => {
    const main = file('Main.djson', [layer({ Repetitions: 1 }, widget([]))]);
    const state = createLiveState();
    frame(main, { widgets: [cell], state });
    expect([...state.widgets.keys()]).toEqual(['Main.djson/0/0.0/cell.djson']);
  });
});
