import { describe, expect, it } from 'vitest';
import { double, int32, type FormulaValue } from '../formula/values';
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

function text(Name: string, expression: string): TextItem {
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

function variable(
  VariableName: string,
  Expression: string,
  flags: Partial<DashboardVariable> = {},
): DashboardVariable {
  return {
    VariableName,
    ValueExpression: { Expression },
    EvaluateOnlyOnce: false,
    OverrideWithParentDashboardVariableWhenAvailable: true,
    EvaluateBeforeScreenRoles: false,
    ...flags,
  };
}

function widget(
  Name: string,
  FileName: string,
  passed: DashboardVariable[] = [],
  props: Partial<WidgetItem['props']> = {},
): WidgetItem {
  return {
    kind: 'WidgetItem',
    props: {
      $type: `${MODELS}.WidgetItem, SimHub.Plugins`,
      Name,
      Visible: true,
      Left: 0,
      Top: 0,
      Width: 100,
      Height: 50,
      AutoSize: true,
      FileName,
      InitialScreenIndex: 0,
      Variables: { DashboardVariables: passed },
      ...props,
    },
  };
}

function layer(...Childrens: Item[]): Layer {
  return {
    kind: 'Layer',
    props: { $type: `${MODELS}.Layer, SimHub.Plugins`, Name: 'layer', Visible: true, Childrens },
  };
}

function group(...Childrens: Item[]): GroupItem {
  return {
    kind: 'GroupItem',
    props: {
      $type: `${MODELS}.GroupItem, SimHub.Plugins`,
      Name: 'group',
      Visible: true,
      Left: 0,
      Top: 0,
      Width: 100,
      Height: 100,
      Childrens,
    },
  };
}

function file(
  fileName: string,
  screens: Item[][],
  variables: DashboardVariable[] = [],
): DashboardFile {
  return {
    fileName,
    dashboard: {
      BaseWidth: 100,
      BaseHeight: 50,
      Variables: { DashboardVariables: variables },
      Screens: screens.map((Items, i) => ({ Name: `${fileName} page ${String(i)}`, Items })),
    },
    metadata: null,
    images: null,
  };
}

interface FrameOptions {
  inputs?: Record<string, FormulaValue>;
  nowMs?: number;
  state?: LiveState;
}

function frame(
  main: DashboardFile,
  widgets: DashboardFile[],
  { inputs = {}, nowMs = 0, state = createLiveState() }: FrameOptions = {},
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

/** The `Text` of the computed widget screen's item at `index`, for the instance at `path`. */
function widgetText(result: LiveScreen, path: string, index = 0): unknown {
  const shown = result.widgets.get(path);
  if (shown === undefined) throw new Error(`No widget screen at ${path}`);
  const item = shown.screen.Items?.[index];
  return item?.kind === 'TextItem' ? item.props.Text : undefined;
}

/** The `Text` of every item of the instance's computed screen. */
function texts(result: LiveScreen, path = '0'): unknown[] {
  return (result.widgets.get(path)?.screen.Items ?? []).map((item) =>
    item.kind === 'TextItem' ? item.props.Text : undefined,
  );
}

function widgetScreen(result: LiveScreen, path: string): Screen | undefined {
  return result.widgets.get(path)?.screen;
}

const gauge = file(
  'Gauge.djson',
  [[text('value', '[variable.Value]'), text('label', '[variable.Label]')]],
  [variable('Value', '9'), variable('Label', "'label'")],
);

describe('variables passed to a widget', () => {
  it('replaces the widget’s own value with the passed one', () => {
    const main = file('Main.djson', [[widget('TC', 'Gauge.djson', [variable('Value', '3')])]]);
    expect(texts(frame(main, [gauge]))).toEqual(['3', 'label']);
  });

  it('keeps the widget’s own value when the parent does not pass the variable', () => {
    const main = file('Main.djson', [[widget('plain', 'Gauge.djson')]]);
    expect(texts(frame(main, [gauge]))).toEqual(['9', 'label']);
  });

  it('keeps the widget’s own value when its variable does not take the parent’s', () => {
    const own = file(
      'Gauge.djson',
      [[text('value', '[variable.Value]')]],
      [variable('Value', '9', { OverrideWithParentDashboardVariableWhenAvailable: false })],
    );
    const main = file('Main.djson', [[widget('TC', 'Gauge.djson', [variable('Value', '3')])]]);
    expect(texts(frame(main, [own]))).toEqual(['9']);
  });

  it('computes the passed formula with the parent’s inputs and variables', () => {
    const main = file(
      'Main.djson',
      [[widget('TC', 'Gauge.djson', [variable('Value', '[variable.Level] * 10 + [Gear]')])]],
      [variable('Level', '[TCLevel]')],
    );
    const result = frame(main, [gauge], { inputs: { TCLevel: int32(4), Gear: int32(2) } });
    expect(texts(result)).toEqual(['42', 'label']);
    expect(result.problems).toEqual([]);
  });

  it('reads a passed variable the widget does not declare', () => {
    const reader = file('Reader.djson', [[text('value', '[variable.Extra]')]]);
    const main = file('Main.djson', [[widget('w', 'Reader.djson', [variable('EXTRA', "'x'")])]]);
    const result = frame(main, [reader]);
    expect(texts(result)).toEqual(['x']);
    expect(result.problems).toEqual([]);
  });

  it('matches the widget file name and the variable names without regard to case', () => {
    const main = file('Main.djson', [[widget('TC', 'GAUGE.DJSON', [variable('value', '3')])]]);
    expect(texts(frame(main, [gauge]))).toEqual(['3', 'label']);
  });

  it('computes a passed EvaluateOnlyOnce variable on the first frame only', () => {
    const main = file('Main.djson', [
      [widget('TC', 'Gauge.djson', [variable('Value', '[TCLevel]', { EvaluateOnlyOnce: true })])],
    ]);
    const state = createLiveState();
    expect(texts(frame(main, [gauge], { inputs: { TCLevel: int32(1) }, state }))).toEqual([
      '1',
      'label',
    ]);
    expect(texts(frame(main, [gauge], { inputs: { TCLevel: int32(2) }, state }))).toEqual([
      '1',
      'label',
    ]);
  });

  it('follows the passed value every frame even when the widget’s variable is computed once', () => {
    const once = file(
      'Gauge.djson',
      [[text('value', '[variable.Value]')]],
      [variable('Value', '9', { EvaluateOnlyOnce: true })],
    );
    const main = file('Main.djson', [
      [widget('TC', 'Gauge.djson', [variable('Value', '[TCLevel]')])],
    ]);
    const state = createLiveState();
    frame(main, [once], { inputs: { TCLevel: int32(1) }, state });
    expect(widgetText(frame(main, [once], { inputs: { TCLevel: int32(2) }, state }), '0')).toBe(
      '2',
    );
  });

  it('reports a passed variable whose formula fails on the WidgetItem, in the parent', () => {
    const main = file('Main.djson', [[widget('TC', 'Gauge.djson', [variable('Value', '1 +')])]]);
    const result = frame(main, [gauge]);
    expect(result.problems).toEqual([
      {
        file: 'Main.djson',
        screen: 'Main.djson page 0',
        item: 'WidgetItem "TC"',
        property: 'Variables.Value',
        reason: 'syntax error: Something is missing here. Add a value, an [input] or a function.',
      },
    ]);
    expect(texts(result)).toEqual(['', 'label']);
  });
});

describe('widget instances', () => {
  it('give two instances of one widget their own values and their own memory', () => {
    const counter = file(
      'Counter.djson',
      [[text('count', '[variable.N]'), text('step', '[variable.Step]')]],
      [
        variable('Step', '1'),
        variable('N', 'if(isnull([variable.N]), 0, [variable.N]) + [variable.Step]'),
      ],
    );
    const main = file('Main.djson', [
      [
        widget('ones', 'Counter.djson', [variable('Step', '1')]),
        widget('tens', 'Counter.djson', [variable('Step', '10')]),
      ],
    ]);
    const state = createLiveState();
    frame(main, [counter], { state });
    const second = frame(main, [counter], { state, nowMs: 16 });
    expect(texts(second, '0')).toEqual(['2', '1']);
    expect(texts(second, '1')).toEqual(['20', '10']);
  });

  it('give each instance its own memory for time-based functions', () => {
    const timer = file(
      'Timer.djson',
      [[text('t', 'if([variable.Run], loopingtimer(1000), -1)')]],
      [variable('Run', 'false')],
    );
    const main = file('Main.djson', [
      [
        widget('a', 'Timer.djson', [variable('Run', 'true')]),
        widget('b', 'Timer.djson', [variable('Run', '[Go]')]),
      ],
    ]);
    const state = createLiveState();
    frame(main, [timer], { state, nowMs: 1000, inputs: { Go: false } });
    const later = frame(main, [timer], { state, nowMs: 1300, inputs: { Go: true } });
    expect(widgetText(later, '0')).toBe('300');
    expect(widgetText(later, '1')).toBe('0');
  });

  it('computes a widget inside a widget with the values its parent widget passes', () => {
    const inner = file('Inner.djson', [[text('v', '[variable.V]')]], [variable('V', "'inner'")]);
    const outer = file(
      'Outer.djson',
      [
        [
          text('label', '[variable.Side]'),
          widget('nested', 'Inner.djson', [variable('V', "[variable.Side] + '!'")]),
        ],
      ],
      [variable('Side', "'none'")],
    );
    const main = file('Main.djson', [
      [
        widget('left', 'Outer.djson', [variable('Side', "'L'")]),
        widget('right', 'Outer.djson', [variable('Side', "'R'")]),
      ],
    ]);
    const result = frame(main, [outer, inner]);
    expect(widgetText(result, '0')).toBe('L');
    expect(widgetText(result, '0/1')).toBe('L!');
    expect(widgetText(result, '1/1')).toBe('R!');
    expect([...result.widgets.keys()].sort()).toEqual(['0', '0/1', '1', '1/1']);
  });

  it('keys an instance by its path through layers and groups', () => {
    const main = file('Main.djson', [
      [
        text('first', '1'),
        layer(text('in layer', '2'), widget('deep', 'Gauge.djson')),
        group(widget('grouped', 'Gauge.djson')),
      ],
    ]);
    expect([...frame(main, [gauge]).widgets.keys()]).toEqual(['1.1', '2.0']);
  });

  it('computes nothing for a hidden WidgetItem', () => {
    const main = file('Main.djson', [
      [widget('hidden', 'Gauge.djson', [variable('Value', '1 +')], { Visible: false })],
    ]);
    const result = frame(main, [gauge]);
    expect(result.widgets.size).toBe(0);
    expect(result.problems).toEqual([]);
  });

  it('stops at a widget that shows itself, and at a missing widget file', () => {
    const looping = file('Loop.djson', [[widget('again', 'Loop.djson')]]);
    const main = file('Main.djson', [[widget('loop', 'Loop.djson'), widget('gone', 'Nope.djson')]]);
    expect([...frame(main, [looping]).widgets.keys()]).toEqual(['0']);
  });

  it('answers the widget’s screen to activescreenname() and the root’s to rootdashboardscreenname()', () => {
    const names = file('Names.djson', [
      [text('names', "activescreenname() + ' in ' + rootdashboardscreenname()")],
    ]);
    const main = file('Main.djson', [[widget('w', 'Names.djson')]]);
    expect(widgetText(frame(main, [names]), '0')).toBe('Names.djson page 0 in Main.djson page 0');
  });
});

describe('the screen a widget shows', () => {
  const pages = file('Pages.djson', [
    [text('first', "'page 0'")],
    [text('second', "'page 1'")],
    [text('third', "'page 2'")],
  ]);
  const bound = (props: Partial<WidgetItem['props']> = {}) =>
    file('Main.djson', [
      [
        widget('pager', 'Pages.djson', [], {
          Bindings: { InitialScreenIndex: formula('[Page]') },
          ...props,
        }),
      ],
    ]);

  it('switches page when a formula on InitialScreenIndex changes', () => {
    const main = bound();
    const state = createLiveState();
    const first = frame(main, [pages], { state, inputs: { Page: int32(0) } });
    expect(first.widgets.get('0')?.screenIndex).toBe(0);
    expect(widgetText(first, '0')).toBe('page 0');
    const next = frame(main, [pages], { state, inputs: { Page: int32(2) } });
    expect(next.widgets.get('0')?.screenIndex).toBe(2);
    expect(widgetText(next, '0')).toBe('page 2');
  });

  it('shows the nearest page for an index outside the pages, and reports it', () => {
    const main = bound();
    const high = frame(main, [pages], { inputs: { Page: int32(7) } });
    expect(high.widgets.get('0')?.screenIndex).toBe(2);
    expect(high.problems).toEqual([
      {
        file: 'Main.djson',
        screen: 'Main.djson page 0',
        item: 'WidgetItem "pager"',
        property: 'InitialScreenIndex',
        reason: '7 selects no screen of Pages.djson, so its screen 3 is shown',
      },
    ]);
    expect(
      frame(main, [pages], { inputs: { Page: int32(-1) } }).widgets.get('0')?.screenIndex,
    ).toBe(0);
  });

  it('shows the first page when InitialScreenIndex is missing', () => {
    const main = file('Main.djson', [
      [widget('w', 'Pages.djson', [], { InitialScreenIndex: undefined })],
    ]);
    const result = frame(main, [pages]);
    expect(result.widgets.get('0')?.screenIndex).toBe(0);
    expect(result.problems).toEqual([]);
  });

  it('keeps the first page it showed with FreezePageChanges', () => {
    const main = bound({ FreezePageChanges: true });
    const state = createLiveState();
    frame(main, [pages], { state, inputs: { Page: int32(1) } });
    const next = frame(main, [pages], { state, inputs: { Page: int32(2) } });
    expect(next.widgets.get('0')?.screenIndex).toBe(1);
    expect(widgetText(next, '0')).toBe('page 1');
  });

  it('shares the widget’s unchanged screen', () => {
    const plain: TextItem = {
      kind: 'TextItem',
      props: { $type: `${MODELS}.TextItem, SimHub.Plugins`, Name: 'plain', Visible: true },
    };
    const still = file('Still.djson', [[plain]]);
    const main = file('Main.djson', [[widget('w', 'Still.djson')]]);
    expect(widgetScreen(frame(main, [still]), '0')).toBe(still.dashboard.Screens?.[0]);
  });
});

describe('widgets and unchanged frames', () => {
  it('reuse an unchanged widget screen and replace it when the passed value changes', () => {
    const main = file('Main.djson', [
      [widget('TC', 'Gauge.djson', [variable('Value', '[TCLevel]')])],
    ]);
    const state = createLiveState();
    const first = frame(main, [gauge], { inputs: { TCLevel: int32(4) }, state });
    const same = frame(main, [gauge], { inputs: { TCLevel: int32(4) }, state });
    expect(widgetScreen(same, '0')).toBe(widgetScreen(first, '0'));
    const changed = frame(main, [gauge], { inputs: { TCLevel: int32(5) }, state });
    expect(widgetScreen(changed, '0')).not.toBe(widgetScreen(first, '0'));
    expect(texts(changed)).toEqual(['5', 'label']);
  });
});

describe('problems inside a widget', () => {
  it('name the widget instance and the widget file', () => {
    const broken = file('Broken.djson', [[text('bad', '[variable.Nope]')]], [variable('V', '1 +')]);
    const outer = file('Outer.djson', [[widget('inner', 'Broken.djson')]]);
    const main = file('Main.djson', [[widget('outer', 'Outer.djson')]]);
    const result = frame(main, [outer, broken]);
    expect(result.problems).toEqual([
      {
        file: 'Broken.djson',
        screen: 'Broken.djson page 0',
        item: 'TextItem "bad"',
        property: 'Text',
        reason:
          'variable.nope is read but never defined in Broken.djson. Add it to the dashboard variables, or check the name.',
        widget:
          'Main.djson › Main.djson page 0 › WidgetItem "outer" › Outer.djson › Outer.djson page 0 › WidgetItem "inner"',
      },
    ]);
    expect(result.variables.problems).toEqual([
      {
        file: 'Broken.djson',
        variable: 'V',
        reason: 'syntax error: Something is missing here. Add a value, an [input] or a function.',
        widget:
          'Main.djson › Main.djson page 0 › WidgetItem "outer" › Outer.djson › Outer.djson page 0 › WidgetItem "inner"',
      },
    ]);
  });
});

describe('numbers passed through', () => {
  it('keep their kind', () => {
    const reader = file(
      'Reader.djson',
      [[text('v', '[variable.Value] / 2')]],
      [variable('Value', '0')],
    );
    const main = file('Main.djson', [
      [widget('w', 'Reader.djson', [variable('Value', '[Speed]')])],
    ]);
    expect(widgetText(frame(main, [reader], { inputs: { Speed: double(7) } }), '0')).toBe('3.5');
  });
});

describe("widget instances' variables", () => {
  it('are listed per shown instance, nested ones included, with the instance label', () => {
    const inner = file(
      'Inner.djson',
      [[text('t', '1')]],
      [variable('Deep', '[variable.Level] * 10')],
    );
    const outer = file(
      'Outer.djson',
      [[widget('inner', 'Inner.djson', [variable('Level', '[variable.Level] + 1')])]],
      [variable('Level', '0'), variable('Broken', '1 +')],
    );
    const main = file(
      'Main.djson',
      [[layer(text('t', '1'), widget('outer', 'Outer.djson', [variable('Level', '[Gear]')]))]],
      [variable('Root', '[Gear] * 2')],
    );
    const result = frame(main, [outer, inner], { inputs: { Gear: int32(3) } });
    expect(result.variables.values).toEqual(new Map([['Root', int32(6)]]));
    const outerLabel = 'Main.djson › Main.djson page 0 › WidgetItem "outer"';
    expect([...result.variables.widgets]).toEqual([
      [
        '0.1',
        {
          label: outerLabel,
          values: new Map<string, FormulaValue>([
            ['Level', int32(3)],
            ['Broken', null],
          ]),
        },
      ],
      [
        '0.1/0',
        {
          label: `${outerLabel} › Outer.djson › Outer.djson page 0 › WidgetItem "inner"`,
          values: new Map([['Deep', int32(40)]]),
        },
      ],
    ]);
  });

  it('list nothing for a dashboard without widgets', () => {
    const main = file('Main.djson', [[text('t', '1')]], [variable('Root', '1')]);
    expect(frame(main, []).variables.widgets.size).toBe(0);
  });
});

describe('a changed widget file', () => {
  it('shows the new widget with nothing left of the old one', () => {
    const counter = (fileName: string) =>
      file(
        fileName,
        [[text('value', '[variable.N]')]],
        [variable('N', 'if(isnull([variable.N]), 0, [variable.N]) + 1')],
      );
    const widgets = [counter('A.djson'), counter('B.djson')];
    const state = createLiveState();
    const shown = (name: string) =>
      texts(frame(file('Main.djson', [[widget('w', name)]]), widgets, { state }));
    shown('A.djson');
    expect(shown('A.djson')).toEqual(['2']);
    expect(shown('B.djson')).toEqual(['1']);
  });
});
