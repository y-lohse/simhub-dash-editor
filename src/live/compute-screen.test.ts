import { describe, expect, it } from 'vitest';
import { parseFormula } from '../formula/parse-formula';
import { double, int32, type FormulaValue } from '../formula/values';
import type {
  Binding,
  Bindings,
  ColorGradientBindingProps,
  DashboardFile,
  FormulaBindingProps,
  GradientItem,
  GroupItem,
  Item,
  Layer,
  RectangleItem,
  Screen,
  TextItem,
} from '../model/dashboard';
import { computeScreen, type BindingProblem } from './compute-screen';
import { createLiveState, type LiveState } from './live-state';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

function formula(Expression: string, extra: Partial<FormulaBindingProps> = {}): Binding {
  return { kind: 'Formula', props: { Mode: 2, Formula: { Expression }, ...extra } };
}

function ramp(Expression: string, extra: Partial<ColorGradientBindingProps>): Binding {
  return { kind: 'ColorGradient', props: { Mode: 4, Formula: { Expression }, ...extra } };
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
      Text: 'literal',
      ...props,
    },
  };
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

function dashboardFile(items: Item[]): DashboardFile {
  return {
    fileName: 'Test.djson',
    dashboard: { BaseWidth: 800, BaseHeight: 480, Screens: [{ Name: 'Main', Items: items }] },
    metadata: null,
    images: null,
  };
}

function firstScreen(file: DashboardFile): Screen {
  const screen = file.dashboard.Screens?.[0];
  if (!screen) throw new Error('The test file has no screen');
  return screen;
}

interface FrameOptions {
  inputs?: Record<string, FormulaValue>;
  nowMs?: number;
  state?: LiveState;
}

function frame(file: DashboardFile, { inputs = {}, nowMs = 0, state }: FrameOptions = {}) {
  const result = computeScreen(
    file,
    firstScreen(file),
    [],
    {
      inputs: new Map(
        Object.entries(inputs).map(([name, value]) => [
          name.includes('.') ? name : `DataCorePlugin.GameData.${name}`,
          value,
        ]),
      ),
      field: [],
      hardware: new Map(),
    },
    { nowMs, random: () => 0 },
    state ?? createLiveState(),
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

function problem(property: string, reason: string, item = 'TextItem "label"'): BindingProblem {
  return { file: 'Test.djson', screen: 'Main', item, property, reason };
}

/** A problem of a formula that failed at `position`. */
function failed(property: string, reason: string, position = 0): BindingProblem {
  return { ...problem(property, `formula error: ${reason}`), position };
}

describe('conversion to the property type', () => {
  it('writes a number into text as default text without a FormatString', () => {
    const file = dashboardFile([text({ Bindings: { Text: formula('[Speed]') } })]);
    expect(propsAt(frame(file, { inputs: { Speed: double(123.456) } }).items, 0).Text).toBe(
      '123.456',
    );
  });

  it("writes a number into text with the binding's FormatString", () => {
    const file = dashboardFile([
      text({ Bindings: { Text: formula('[Speed]', { FormatString: '0.0' }) } }),
    ]);
    expect(propsAt(frame(file, { inputs: { Speed: double(123.456) } }).items, 0).Text).toBe(
      '123.5',
    );
  });

  it('reports a FormatString that cannot format the result and keeps the literal', () => {
    const file = dashboardFile([
      text({ Bindings: { Text: formula('1.5', { FormatString: 'X' }) } }),
    ]);
    const result = frame(file);
    expect(propsAt(result.items, 0).Text).toBe('literal');
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]?.reason).toMatch(/^FormatString "X": /);
  });

  it('ignores a FormatString on a property that is not text', () => {
    const file = dashboardFile([
      text({ Bindings: { Left: formula('12.345', { FormatString: '0' }) } }),
    ]);
    expect(propsAt(frame(file).items, 0).Left).toBe(12.345);
  });

  it('reads colour text, named colours and #RGB into #AARRGGBB', () => {
    const file = dashboardFile([
      text({ Bindings: { TextColor: formula("'red'"), BackgroundColor: formula("'#0F8'") } }),
    ]);
    const props = propsAt(frame(file).items, 0);
    expect(props.TextColor).toBe('#FFFF0000');
    expect(props.BackgroundColor).toBe('#FF00FF88');
  });

  it('computes the settings of a text shadow', () => {
    const file = dashboardFile([
      text({
        Bindings: {
          ShadowColor: formula("'red'"),
          ShadowDepth: formula('2 + 3'),
          ShadowBlur: formula('4'),
          ShadowDirection: formula('22.5'),
        },
      }),
    ]);
    const result = frame(file);
    expect(propsAt(result.items, 0)).toMatchObject({
      ShadowColor: '#FFFF0000',
      ShadowDepth: 5,
      ShadowBlur: 4,
      ShadowDirection: 22.5,
    });
    expect(result.problems).toEqual([]);
  });

  it('fails on text that is not a colour', () => {
    const file = dashboardFile([text({ Bindings: { TextColor: formula("'reddish'") } })]);
    expect(frame(file).problems).toEqual([problem('TextColor', '"reddish" is not a colour')]);
  });

  it('turns colour text into a solid brush for a Brush property', () => {
    const item: GradientItem = {
      kind: 'GradientItem',
      props: {
        $type: `${MODELS}.GradientItem, SimHub.Plugins`,
        Name: 'gradient',
        Bindings: { Color: formula("'#80123456'") },
      },
    };
    expect(propsAt(frame(dashboardFile([item])).items, 0).Color).toEqual({
      SolidColorBrush: { '@Color': '#80123456' },
    });
  });

  it('converts numbers, text and true/false into a double', () => {
    const file = dashboardFile([
      text({
        Bindings: {
          Left: formula('10 / 4'),
          Top: formula("'7.25'"),
          Width: formula('true'),
          Opacity: formula('int(3)'),
        },
      }),
    ]);
    const result = frame(file);
    const props = propsAt(result.items, 0);
    expect(props.Left).toBe(2.5);
    expect(props.Top).toBe(7.25);
    expect(props.Width).toBe(1);
    expect(result.problems).toEqual([
      failed('Opacity', 'Unknown function: int. Find it in the Reference tab.'),
    ]);
  });

  it('rounds a number to the nearest whole number, halves to even, for an int property', () => {
    const file = dashboardFile([
      rectangle({
        BorderStyle: {
          Bindings: {
            BorderTop: formula('2.5'),
            BorderBottom: formula('3.5'),
            BorderLeft: formula('2.6'),
            BorderRight: formula('-1.5'),
          },
        },
      }),
    ]);
    expect(propsAt(frame(file).items, 0).BorderStyle).toMatchObject({
      BorderTop: 2,
      BorderBottom: 4,
      BorderLeft: 3,
      BorderRight: -2,
    });
  });

  it('fails on a whole number outside Int32 and on decimal text for an int property', () => {
    const file = dashboardFile([
      rectangle({
        BorderStyle: {
          BorderTop: 1,
          Bindings: { BorderTop: formula('2147483648'), BorderLeft: formula("'2.5'") },
        },
      }),
    ]);
    const result = frame(file);
    expect(propsAt(result.items, 0).BorderStyle).toEqual(expect.objectContaining({ BorderTop: 1 }));
    expect(result.problems.map((p) => p.reason)).toEqual([
      '2147483648 is not a whole number in the Int32 range',
      '"2.5" is not a whole number in the Int32 range',
    ]);
  });

  it('converts numbers and text into true/false', () => {
    const file = dashboardFile([
      text({ Bindings: { UseMonospacedText: formula('2'), BlinkEnabled: formula("'False'") } }),
    ]);
    const props = propsAt(frame(file).items, 0);
    expect(props.UseMonospacedText).toBe(true);
    expect(props.BlinkEnabled).toBe(false);
  });

  it('fails on text that is not true or false, and on null for every type but text', () => {
    const file = dashboardFile([
      text({
        Bindings: {
          Text: formula('[Missing]'),
          UseMonospacedText: formula("'yes'"),
          Left: formula('[Missing]'),
        },
      }),
    ]);
    const result = frame(file);
    expect(propsAt(result.items, 0).Text).toBe('');
    expect(result.problems).toEqual([
      problem('UseMonospacedText', '"yes" is not true or false'),
      problem('Left', 'the result is null, which is not a double'),
    ]);
  });

  it('fails on an infinite number', () => {
    const file = dashboardFile([text({ Bindings: { Width: formula('1.0 / 0') } })]);
    expect(frame(file).problems).toEqual([
      failed(
        'Width',
        'The result is infinite or not a number. Check for a division by zero with if().',
      ),
    ]);
  });
});

describe('blur and skew', () => {
  it('take a formula, without a problem', () => {
    const file = dashboardFile([
      rectangle({
        Bindings: {
          BlurRadius: formula('[Speed] / 10'),
          SkewAngleX: formula('[Speed] - 100'),
          SkewAngleY: formula('-5'),
        },
      }),
      group({ Bindings: { BlurRadius: formula('3') } }),
      layer({ Bindings: { BlurRadius: formula('4') } }),
    ]);
    const { screen, problems } = frame(file, { inputs: { Speed: double(125) } });
    expect(problems).toEqual([]);
    const [box, holder, folder] = screen.Items ?? [];
    expect(box?.props).toMatchObject({ BlurRadius: 12.5, SkewAngleX: 25, SkewAngleY: -5 });
    expect(holder?.props).toMatchObject({ BlurRadius: 3 });
    expect(folder?.props).toMatchObject({ BlurRadius: 4 });
  });
});

describe('sub-objects', () => {
  it('computes BorderStyle bindings', () => {
    const file = dashboardFile([
      rectangle({
        BorderStyle: {
          BorderColor: '#FFFFFFFF',
          BorderTop: 1,
          Bindings: { BorderColor: formula("'#00ff00'"), BorderTop: formula('[Speed] / 10') },
        },
      }),
    ]);
    const props = propsAt(frame(file, { inputs: { Speed: int32(40) } }).items, 0);
    expect(props.BorderStyle).toMatchObject({ BorderColor: '#FF00FF00', BorderTop: 4 });
  });

  it('computes TextPadding bindings', () => {
    const file = dashboardFile([
      text({ TextPadding: { PaddingLeft: 0, Bindings: { PaddingLeft: formula('5 * 3') } } }),
    ]);
    expect(propsAt(frame(file).items, 0).TextPadding).toMatchObject({ PaddingLeft: 15 });
  });

  it('names the sub-object in its problems', () => {
    const file = dashboardFile([
      rectangle({ BorderStyle: { Bindings: { BorderColor: formula("'nope'") } } }),
    ]);
    expect(frame(file).problems).toEqual([
      problem('BorderStyle.BorderColor', '"nope" is not a colour', 'RectangleItem "box"'),
    ]);
  });
});

describe('GroupItem layout', () => {
  const second = rectangle({ Name: 'b', Height: 40 });
  const children = [rectangle({ Name: 'a', Height: 30 }), second];

  it('stacks the children again when a GroupPadding binding changes', () => {
    const file = dashboardFile([
      group({
        ChildsPositioning: 1,
        GroupPadding: { PaddingTop: 0, Bindings: { PaddingTop: formula('[Gap]') } },
        Childrens: children,
      }),
    ]);
    const items = frame(file, { inputs: { Gap: int32(10) } }).items;
    expect(propsAt(items, 0).GroupPadding).toMatchObject({ PaddingTop: 10 });
    expect(propsAt(items, 0, 0).Top).toBe(10);
    expect(propsAt(items, 0, 1).Top).toBe(40);
  });

  it("stacks the children from a child's computed size", () => {
    const file = dashboardFile([
      group({
        ChildsPositioning: 1,
        Childrens: [rectangle({ Name: 'a', Bindings: { Height: formula('55') } }), second],
      }),
    ]);
    const items = frame(file).items;
    expect(propsAt(items, 0, 0)).toMatchObject({ Top: 0, Height: 55 });
    expect(propsAt(items, 0, 1).Top).toBe(55);
  });

  it('leaves out a child hidden by a binding', () => {
    const file = dashboardFile([
      group({
        ChildsPositioning: 1,
        Childrens: [rectangle({ Name: 'a', Bindings: { Visible: formula('false') } }), second],
      }),
    ]);
    expect(propsAt(frame(file).items, 0, 1).Top).toBe(0);
  });
});

describe('colour ramp (Mode 4)', () => {
  const twoColours = {
    StartColor: '#FF000000',
    StartColorValue: 0,
    EndColor: '#FFC86400',
    EndColorValue: 100,
  };
  const threeColours = {
    ...twoColours,
    EndColor: '#FFC8C8C8',
    EnableMiddleColor: true,
    MiddleColor: '#FF00C800',
    MiddleColorValue: 50,
  };

  function sampled(stops: Partial<ColorGradientBindingProps>, value: number) {
    const file = dashboardFile([
      rectangle({ Bindings: { BackgroundColor: ramp(String(value), stops) } }),
    ]);
    return propsAt(frame(file).items, 0).BackgroundColor;
  }

  it('samples two colours inside the range', () => {
    expect(sampled(twoColours, 25)).toBe('#FF321900');
  });

  it('keeps the end colours outside a two-colour range', () => {
    expect(sampled(twoColours, -5)).toBe('#FF000000');
    expect(sampled(twoColours, 150)).toBe('#FFC86400');
  });

  it('samples three colours on either side of the middle', () => {
    expect(sampled(threeColours, 25)).toBe('#FF006400');
    expect(sampled(threeColours, 75)).toBe('#FF64C864');
  });

  it('keeps the end colours outside a three-colour range', () => {
    expect(sampled(threeColours, -1)).toBe('#FF000000');
    expect(sampled(threeColours, 200)).toBe('#FFC8C8C8');
  });

  it('ignores the middle colour unless it is enabled', () => {
    expect(sampled({ ...threeColours, EnableMiddleColor: false }, 50)).toBe('#FF646464');
  });

  it('reports a ramp on a property that is not a colour, and a ramp without its colours', () => {
    const file = dashboardFile([
      rectangle({
        Bindings: {
          Left: ramp('1', twoColours),
          BackgroundColor: ramp('1', { EndColor: '#FF000000' }),
        },
      }),
    ]);
    expect(frame(file).problems.map((p) => [p.property, p.reason])).toEqual([
      [
        'Left',
        'a colour scale (Mode 4) only applies to a colour property, so SimHub ignores this binding',
      ],
      ['BackgroundColor', 'the colour scale has no start colour'],
    ]);
  });
});

describe('order and hidden items', () => {
  it('computes Visible first and nothing else on a hidden item', () => {
    const file = dashboardFile([
      text({ Bindings: { Text: formula('unknown()'), Visible: formula('[Show]') } }),
    ]);
    const hidden = frame(file, { inputs: { Show: false } });
    expect(hidden.problems).toEqual([]);
    expect(propsAt(hidden.items, 0)).toMatchObject({ Visible: false, Text: 'literal' });
    expect(frame(file, { inputs: { Show: true } }).problems).toEqual([
      failed('Text', 'Unknown function: unknown. Find it in the Reference tab.'),
    ]);
  });

  it("computes neither a hidden item's sub-objects nor its children", () => {
    const failing = formula('unknown()');
    const file = dashboardFile([
      layer({
        Visible: false,
        Childrens: [text({ Bindings: { Text: failing } })],
      }),
      group({
        Bindings: { Visible: formula('1 = 2') },
        BorderStyle: { Bindings: { BorderColor: failing } },
        Childrens: [text({ Bindings: { Text: failing } })],
      }),
    ]);
    const result = frame(file);
    expect(result.problems).toEqual([]);
    expect(result.items[0]).toBe(firstScreen(file).Items?.[0]);
  });

  it('computes Visible, then a layer’s Repetitions, before the bindings written above them', () => {
    const step = (letter: string) => `setvalue('order', getvalue('order', '') + '${letter}') != ''`;
    const file = dashboardFile([
      text({
        Bindings: { Text: formula("getvalue('order', '')"), Visible: formula(step('V')) },
      }),
      layer({
        Bindings: {
          Name: formula("getvalue('order', '')"),
          Repetitions: formula(`if(${step('R')}, 2, 0)`),
          Visible: formula(step('V')),
        },
      }),
    ]);
    const items = frame(file).items;
    expect(propsAt(items, 0).Text).toBe('V');
    expect(propsAt(items, 1)).toMatchObject({ Name: 'VVR', Repetitions: 2 });
  });

  it("computes a layer's Repetitions", () => {
    const file = dashboardFile([
      layer({ Repetitions: 0, Bindings: { Repetitions: formula('2 + 1') } }),
    ]);
    expect(propsAt(frame(file).items, 0).Repetitions).toBe(3);
  });
});

describe('failures', () => {
  it('keeps the written value on the first frame and the last value on later ones', () => {
    const file = dashboardFile([text({ Bindings: { Text: formula('[Speed] * 2') } })]);
    const state = createLiveState();
    const failing = {
      problems: [
        failed('Text', 'Null operand for *: a value is empty. Give it a default with isnull().'),
      ],
    };
    expect(frame(file, { state })).toMatchObject(failing);
    expect(propsAt(frame(file, { state }).items, 0).Text).toBe('literal');
    expect(propsAt(frame(file, { state, inputs: { Speed: int32(5) } }).items, 0).Text).toBe('10');
    expect(frame(file, { state })).toMatchObject(failing);
    expect(propsAt(frame(file, { state }).items, 0).Text).toBe('10');
    expect(propsAt(frame(file, { state }).items, 0).Text).toBe('10');
  });

  it('keeps the last value when the result cannot be converted', () => {
    const file = dashboardFile([text({ Left: 3, Bindings: { Left: formula('[X]') } })]);
    const state = createLiveState();
    expect(propsAt(frame(file, { state, inputs: { X: 'nope' } }).items, 0).Left).toBe(3);
    expect(propsAt(frame(file, { state, inputs: { X: int32(8) } }).items, 0).Left).toBe(8);
    expect(propsAt(frame(file, { state, inputs: { X: 'nope' } }).items, 0).Left).toBe(8);
  });

  it('lists each problem once', () => {
    const file = dashboardFile([
      text({ Bindings: { Text: formula('unknown()') } }),
      text({ Bindings: { Text: formula('unknown()') } }),
      text({ Bindings: { TextColor: formula('unknown()') } }),
    ]);
    expect(frame(file).problems).toEqual([
      failed('Text', 'Unknown function: unknown. Find it in the Reference tab.'),
      failed('TextColor', 'Unknown function: unknown. Find it in the Reference tab.'),
    ]);
  });

  it('reports a syntax error and a binding without a formula', () => {
    const file = dashboardFile([
      text({
        Bindings: { Text: formula('1 +'), Left: { kind: 'Formula', props: { Mode: 2 } } },
      }),
    ]);
    const parsed = parseFormula('1 +');
    if (!('error' in parsed)) throw new Error('Expected a syntax error');
    const { position, message } = parsed.error;
    expect(frame(file).problems).toEqual([
      { ...problem('Text', `syntax error: ${message}`), position },
      problem('Left', 'the binding has no formula'),
    ]);
  });
});

describe('bindings the editor does not compute', () => {
  it('lists JavaScript formulas as unsupported without evaluating them', () => {
    const file = dashboardFile([
      text({
        Bindings: {
          Text: {
            kind: 'Formula',
            props: { Mode: 2, Formula: { Expression: "return $prop('Speed');", Interpreter: 1 } },
          },
        },
      }),
    ]);
    const state = createLiveState();
    const result = frame(file, { state });
    expect(result.problems).toEqual([
      problem('Text', 'JavaScript formulas are not supported; the written value is kept'),
    ]);
    expect(propsAt(result.items, 0).Text).toBe('literal');
    expect(state.formulas.size).toBe(0);
  });

  it('warns about a target the item does not have and one SimHub cannot bind', () => {
    const file = dashboardFile([
      text({
        Bindings: { BorderColor: formula("'red'"), HorizontalAlignment: formula('1') },
      }),
    ]);
    expect(frame(file).problems).toEqual([
      problem('BorderColor', 'the item has no such property, so SimHub ignores this binding'),
      problem(
        'HorizontalAlignment',
        'SimHub cannot bind this property (not text, number, true/false, colour or brush), so it ignores this binding',
      ),
    ]);
  });

  it('warns about an unknown binding mode', () => {
    const file = dashboardFile([
      text({ Bindings: { Text: { kind: 'Opaque', props: { Mode: 3 } } } }),
    ]);
    expect(frame(file).problems).toEqual([
      problem('Text', 'binding Mode 3 is not one SimHub knows'),
    ]);
  });

  it('warns about bindings on an item type the editor does not know', () => {
    const file = dashboardFile([
      {
        kind: 'Opaque',
        props: {
          $type: `${MODELS}.DialGaugeItem, SimHub.Plugins`,
          Name: 'dial',
          Bindings: { Value: { Mode: 2, Formula: { Expression: '1' } } },
        },
      },
    ]);
    expect(frame(file).problems).toEqual([
      problem(
        'Bindings',
        'the editor does not know this item type, so its bindings are not computed',
        'DialGaugeItem "dial"',
      ),
    ]);
  });
});

describe('the model and the formula cache', () => {
  it('never changes the model and shares what no binding changed', () => {
    const unbound = rectangle({ Name: 'unbound', BorderStyle: { BorderTop: 2 } });
    const bound = text({
      BorderStyle: { BorderTop: 1 },
      TextPadding: { PaddingTop: 1, Bindings: { PaddingTop: formula('4') } },
      Bindings: { Text: formula("'computed'") },
    });
    const file = dashboardFile([unbound, layer({ Childrens: [bound] })]);
    const before = JSON.stringify(file);
    const result = frame(file);
    expect(JSON.stringify(file)).toBe(before);
    expect(result.items[0]).toBe(unbound);
    const computed = propsAt(result.items, 1, 0);
    expect(computed.Text).toBe('computed');
    expect(computed.BorderStyle).toBe(bound.props.BorderStyle);
    expect(computed.TextPadding).not.toBe(bound.props.TextPadding);
  });

  it('returns the screen itself when nothing is bound', () => {
    const file = dashboardFile([rectangle()]);
    expect(frame(file).screen).toBe(firstScreen(file));
  });

  it('parses each expression text once and reuses it', () => {
    const state = createLiveState();
    const cached = parseFormula("'from the cache'");
    if ('error' in cached) throw new Error(cached.error.message);
    state.formulas.set("'written'", cached);
    const file = dashboardFile([
      text({ Bindings: { Text: formula("'written'") } }),
      text({ Bindings: { Text: formula('1 + 1') } }),
      text({ Bindings: { Text: formula('1 + 1') } }),
    ]);
    const items = frame(file, { state }).items;
    expect(propsAt(items, 0).Text).toBe('from the cache');
    expect(propsAt(items, 1).Text).toBe('2');
    expect([...state.formulas.keys()]).toEqual(["'written'", '1 + 1']);
  });

  it('throws for a screen that is not in the file', () => {
    const file = dashboardFile([]);
    expect(() =>
      computeScreen(
        file,
        { Name: 'Other' },
        [],
        { inputs: new Map(), field: [], hardware: new Map() },
        { nowMs: 0, random: () => 0 },
        createLiveState(),
        'driving',
      ),
    ).toThrow("The screen is not one of Test.djson's screens");
  });
});

describe('reusing unchanged results', () => {
  const gradient = (Name: string, bindings: Bindings): GradientItem => ({
    kind: 'GradientItem',
    props: { $type: `${MODELS}.GradientItem, SimHub.Plugins`, Name, Bindings: bindings },
  });

  /** Top level: a, b, a layer of c and d, a stacking group of e and f, each bound. */
  const file = dashboardFile([
    text({
      Name: 'a',
      BorderStyle: { BorderTop: 1 },
      Bindings: { Text: formula('[A]'), TextColor: formula("'#FF0000'") },
    }),
    gradient('b', { Color: formula("'#80123456'") }),
    layer({
      Childrens: [
        text({ Name: 'c', Bindings: { Text: formula('[C]') } }),
        rectangle({
          Name: 'd',
          BorderStyle: { BorderTop: 1, Bindings: { BorderColor: formula("'#00ff00'") } },
        }),
      ],
    }),
    group({
      ChildsPositioning: 1,
      GroupPadding: { PaddingTop: 0, Bindings: { PaddingTop: formula('10') } },
      Childrens: [
        rectangle({ Name: 'e', Bindings: { BackgroundColor: formula('[E]') } }),
        rectangle({ Name: 'f', Bindings: { Opacity: formula('50') } }),
      ],
    }),
  ]);
  const inputs = { A: 'one', C: 'one', E: '#111111' };

  function expectSame(actual: (Item | undefined)[], expected: (Item | undefined)[]) {
    expect(actual).toHaveLength(expected.length);
    actual.forEach((item, i) => {
      expect(item).toBe(expected[i]);
    });
  }

  it('returns the same screen object when nothing changed', () => {
    const state = createLiveState();
    const first = frame(file, { state, inputs });
    expect(first.screen).not.toBe(firstScreen(file));
    expect(frame(file, { state, inputs, nowMs: 17 }).screen).toBe(first.screen);
  });

  it('replaces only the path of the item whose value changed', () => {
    const state = createLiveState();
    const first = frame(file, { state, inputs }).items;
    const a = frame(file, { state, inputs: { ...inputs, A: 'two' } }).items;
    expect(propsAt(a, 0).Text).toBe('two');
    expect(a[0]).not.toBe(first[0]);
    expectSame(a.slice(1), first.slice(1));

    const c = frame(file, { state, inputs: { ...inputs, A: 'two', C: 'two' } }).items;
    const [cLayer, aLayer] = [c[2], a[2]];
    if (cLayer?.kind !== 'Layer' || aLayer?.kind !== 'Layer') throw new Error('No layer');
    expect(cLayer).not.toBe(aLayer);
    expect(cLayer.props.Childrens?.[0]).not.toBe(aLayer.props.Childrens?.[0]);
    expect(cLayer.props.Childrens?.[1]).toBe(aLayer.props.Childrens?.[1]);
    expectSame([c[0], c[1], c[3]], [a[0], a[1], a[3]]);
  });

  it('replaces only the changed child of a group laid out again', () => {
    const state = createLiveState();
    const first = frame(file, { state, inputs }).items;
    const e = frame(file, { state, inputs: { ...inputs, E: '#222222' } }).items;
    const [eGroup, firstGroup] = [e[3], first[3]];
    if (eGroup?.kind !== 'GroupItem' || firstGroup?.kind !== 'GroupItem')
      throw new Error('No group');
    expect(propsAt(e, 3, 0)).toMatchObject({ Top: 10, BackgroundColor: '#FF222222' });
    expect(propsAt(e, 3, 1)).toMatchObject({ Top: 30, Opacity: 50 });
    expect(eGroup).not.toBe(firstGroup);
    expect(eGroup.props.Childrens?.[0]).not.toBe(firstGroup.props.Childrens?.[0]);
    expect(eGroup.props.Childrens?.[1]).toBe(firstGroup.props.Childrens?.[1]);
    expectSame(e.slice(0, 3), first.slice(0, 3));
  });

  it('does not make a new screen when a failing binding keeps its last value', () => {
    const failing = dashboardFile([text({ Bindings: { Text: formula('[Speed] * 2') } })]);
    const state = createLiveState();
    expect(frame(failing, { state }).screen).toBe(firstScreen(failing));
    const set = frame(failing, { state, inputs: { Speed: int32(5) } });
    const kept = frame(failing, { state });
    expect(kept.problems).toHaveLength(1);
    expect(propsAt(kept.items, 0).Text).toBe('10');
    expect(kept.screen).toBe(set.screen);
  });

  it('computes again from an edited item, even when the values are the same', () => {
    const state = createLiveState();
    frame(file, { state, inputs });
    const [edited, ...rest] = firstScreen(file).Items ?? [];
    if (edited?.kind !== 'TextItem') throw new Error('No text');
    const BorderStyle = { BorderTop: 1 };
    const copy = dashboardFile([{ ...edited, props: { ...edited.props, BorderStyle } }, ...rest]);
    expect(propsAt(frame(copy, { state, inputs }).items, 0).BorderStyle).toBe(BorderStyle);
  });
});

describe('formula context', () => {
  it('keeps separate blink memory for each binding across frames', () => {
    const blink = formula("blink('b', 100, true)");
    const file = dashboardFile([
      text({ Name: 'a', Bindings: { Text: blink } }),
      text({ Name: 'b', Bindings: { Visible: formula('[ShowB]'), Text: blink } }),
    ]);
    const state = createLiveState();
    const texts = (nowMs: number, ShowB: boolean) => {
      const items = frame(file, { state, nowMs, inputs: { ShowB } }).items;
      return [propsAt(items, 0).Text, propsAt(items, 1).Text];
    };
    expect(texts(0, false)).toEqual(['True', 'literal']);
    expect(texts(150, true)).toEqual(['False', 'True']);
    expect(texts(250, true)).toEqual(['True', 'False']);
  });

  it('computes a changed dashboard size at once, also within a refresh limit', () => {
    const item = text({
      MinimumRefreshIntervalMS: 60000,
      Bindings: { Text: formula("'' + dashboardwidth() + 'x' + dashboardheight()") },
    });
    const file = dashboardFile([item]);
    const resized = { ...file, dashboard: { ...file.dashboard, BaseWidth: 400 } };
    const state = createLiveState();

    expect(propsAt(frame(file, { state }).items, 0).Text).toBe('800x480');
    expect(propsAt(frame(resized, { state, nowMs: 16 }).items, 0).Text).toBe('400x480');
  });

  it('gives formulas the dashboard size, the screen name and a store kept between frames', () => {
    const file = dashboardFile([
      text({
        Bindings: {
          Text: formula("activescreenname() + ' ' + dashboardwidth() + 'x' + dashboardheight()"),
          Name: formula("setvalue('n', getvalue('n', 0) + 1)"),
        },
      }),
    ]);
    const state = createLiveState();
    frame(file, { state });
    const props = propsAt(frame(file, { state }).items, 0);
    expect(props.Text).toBe('Main 800x480');
    expect(props.Name).toBe('2');
  });

  it('gives formulas the RPM range and the wall clock from the inputs', () => {
    const file = dashboardFile([
      text({
        Bindings: {
          Text: formula('getrpmtickvalue(50)'),
          UseMonospacedText: formula('#1:00 AM# = #01/01/1970 1:00 AM#'),
        },
      }),
    ]);
    const props = propsAt(
      frame(file, {
        inputs: {
          CarSettings_MinimumShownRPM: int32(1000),
          CarSettings_MaxRPM: double(9000),
          'DataCorePlugin.CurrentDateTime': { kind: 'date', ticks: 621355968000000000n },
        },
      }).items,
      0,
    );
    expect(props.Text).toBe('5000');
    expect(props.UseMonospacedText).toBe(true);
    expect(frame(file).problems.map((p) => p.reason)).toEqual([
      'formula error: getrpmtickvalue requires dashboard.minimumShownRpm',
      'formula error: Invalid invariant DateTime literal. Write it as #12/31/2026 14:30:00#.',
    ]);
  });
});
