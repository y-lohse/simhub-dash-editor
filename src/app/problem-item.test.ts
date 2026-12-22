import { describe, expect, it } from 'vitest';
import type { BindingProblem } from '../live/compute-screen';
import type { Binding, Item } from '../model/dashboard';
import { itemAtPath, itemProblems, problemItemPath } from './problem-item';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';
const bound: Binding = { kind: 'Formula', props: { Mode: 2, Formula: { Expression: '1' } } };

function text(Name: string | undefined, bindings: Record<string, Binding> = {}): Item {
  return {
    kind: 'TextItem',
    props: {
      $type: `${MODELS}.TextItem, SimHub.Plugins`,
      ...(Name === undefined ? {} : { Name }),
      Bindings: bindings,
    },
  };
}

function layer(Name: string, Childrens: Item[]): Item {
  return { kind: 'Layer', props: { $type: `${MODELS}.Layer, SimHub.Plugins`, Name, Childrens } };
}

const items: Item[] = [
  text('speed', { Text: bound }),
  layer('rows', [
    text('speed', { TextColor: bound }),
    text(undefined, { Text: bound }),
    { kind: 'Opaque', props: { $type: `${MODELS}.DialGaugeItem, SimHub.Plugins`, Name: 'dial' } },
  ]),
];

function problem(item: string, property: string, extra: Partial<BindingProblem> = {}) {
  return { file: 'Test.djson', screen: 'Main', item, property, reason: 'broken', ...extra };
}

describe('problemItemPath', () => {
  it("finds the item its label names, preferring one bound on the problem's property", () => {
    expect(problemItemPath(items, problem('TextItem "speed"', 'Text'))).toBe('0');
    expect(problemItemPath(items, problem('TextItem "speed"', 'TextColor'))).toBe('1.0');
    expect(problemItemPath(items, problem('TextItem "speed"', 'BlinkDelay'))).toBe('0');
    expect(problemItemPath(items, problem('TextItem (unnamed)', 'Text'))).toBe('1.1');
    expect(problemItemPath(items, problem('DialGaugeItem "dial"', 'Bindings'))).toBe('1.2');
  });

  it('finds the original of an item in a layer copy', () => {
    const copied = problem('TextItem "speed"', 'TextColor', { copy: 'Layer "rows" copy 2' });
    expect(problemItemPath(items, copied)).toBe('1.0');
  });

  it("is null inside a widget or when no item has the problem's label", () => {
    const inWidget = problem('TextItem "speed"', 'Text', { widget: 'Test.djson › Main › W' });
    expect(problemItemPath(items, inWidget)).toBeNull();
    expect(problemItemPath(items, problem('TextItem "gear"', 'Text'))).toBeNull();
  });

  it('matches a sub-object property', () => {
    const boxed = [
      text('a'),
      {
        kind: 'RectangleItem',
        props: {
          $type: `${MODELS}.RectangleItem, SimHub.Plugins`,
          Name: 'a',
          BorderStyle: { Bindings: { BorderColor: bound } },
        },
      } satisfies Item,
      {
        kind: 'RectangleItem',
        props: { $type: `${MODELS}.RectangleItem, SimHub.Plugins`, Name: 'a' },
      } satisfies Item,
    ];
    expect(problemItemPath(boxed, problem('RectangleItem "a"', 'BorderStyle.BorderColor'))).toBe(
      '1',
    );
  });
});

describe('itemAtPath', () => {
  it('walks into containers and is undefined past the end', () => {
    expect(itemAtPath(items, '1.1')).toBe(
      items[1]?.kind === 'Layer' && items[1].props.Childrens?.[1],
    );
    expect(itemAtPath(items, '0')).toBe(items[0]);
    expect(itemAtPath(items, '1.5')).toBeUndefined();
    expect(itemAtPath(items, '0.0')).toBeUndefined();
  });
});

describe('itemProblems', () => {
  it("keeps the problems naming the item's label, outside widgets", () => {
    const own = problem('TextItem "speed"', 'Text');
    const problems = [
      own,
      problem('TextItem "gear"', 'Text'),
      problem('TextItem "speed"', 'Text', { widget: 'Test.djson › Main › W' }),
    ];
    expect(itemProblems(problems, text('speed'))).toEqual([own]);
  });
});
