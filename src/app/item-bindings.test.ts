import { describe, expect, it } from 'vitest';
import type { Binding, Item } from '../model/dashboard';
import { itemBindings } from './item-bindings';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

const formula = (Expression: string, Interpreter?: number): Binding => ({
  kind: 'Formula',
  props: {
    Mode: 2,
    Formula: { Expression, ...(Interpreter === undefined ? {} : { Interpreter }) },
  },
});

describe('itemBindings', () => {
  it("lists a text's own bindings, then its BorderStyle and TextPadding ones", () => {
    const item: Item = {
      kind: 'TextItem',
      props: {
        $type: `${MODELS}.TextItem, SimHub.Plugins`,
        TextPadding: { Bindings: { PaddingLeft: formula('4') } },
        BorderStyle: { Bindings: { BorderColor: formula("'Red'") } },
        Bindings: { Text: formula('[Speed]'), Visible: formula('true') },
      },
    };
    expect(itemBindings(item)).toEqual([
      { property: 'Text', mode: 'formula', formula: '[Speed]' },
      { property: 'Visible', mode: 'formula', formula: 'true' },
      { property: 'BorderStyle.BorderColor', mode: 'formula', formula: "'Red'" },
      { property: 'TextPadding.PaddingLeft', mode: 'formula', formula: '4' },
    ]);
  });

  it("lists a group's GroupPadding and ChildsMargin bindings", () => {
    const item: Item = {
      kind: 'GroupItem',
      props: {
        $type: `${MODELS}.GroupItem, SimHub.Plugins`,
        GroupPadding: { Bindings: { PaddingTop: formula('1') } },
        ChildsMargin: { Bindings: { MarginBottom: formula('2') } },
        BorderStyle: { Bindings: { BorderTop: formula('3') } },
      },
    };
    expect(itemBindings(item).map((binding) => binding.property)).toEqual([
      'BorderStyle.BorderTop',
      'GroupPadding.PaddingTop',
      'ChildsMargin.MarginBottom',
    ]);
  });

  it('names each binding mode, a JavaScript formula as unsupported', () => {
    const item: Item = {
      kind: 'RectangleItem',
      props: {
        $type: `${MODELS}.RectangleItem, SimHub.Plugins`,
        Bindings: {
          BackgroundColor: {
            kind: 'ColorGradient',
            props: { Mode: 4, Formula: { Expression: '[Rpm]' } },
          },
          Opacity: formula('return 1;', 1),
          Width: formula('5', 7),
          Height: { kind: 'Opaque', props: { Mode: 9 } },
          Left: { kind: 'Formula', props: { Mode: 2 } },
        },
      },
    };
    expect(itemBindings(item)).toEqual([
      { property: 'BackgroundColor', mode: 'colour scale', formula: '[Rpm]' },
      { property: 'Opacity', mode: 'JavaScript (unsupported)', formula: 'return 1;' },
      { property: 'Width', mode: 'unknown', formula: '5' },
      { property: 'Height', mode: 'unknown', formula: null },
      { property: 'Left', mode: 'formula', formula: null },
    ]);
  });

  it('lists nothing for an item the model does not understand', () => {
    const item: Item = { kind: 'Opaque', props: { Bindings: { Value: { Mode: 2 } } } };
    expect(itemBindings(item)).toEqual([]);
  });
});
