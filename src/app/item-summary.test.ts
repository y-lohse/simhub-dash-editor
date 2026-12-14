import { describe, expect, it } from 'vitest';
import type { Binding, Item } from '../model/dashboard';
import { bindingCount, childItems, itemName, itemType, keyProperties } from './item-summary';

const T = <Name extends string>(name: Name) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins` as const;

const formula: Binding = { kind: 'Formula', props: { Mode: 2, Formula: { Expression: '1' } } };

const text: Item = {
  kind: 'TextItem',
  props: {
    $type: T('TextItem'),
    Name: 'Gear',
    Left: 10,
    Top: 20,
    Width: 100,
    Text: 'N',
    Bindings: { Text: formula, Visible: formula },
    BorderStyle: { Bindings: { BorderColor: formula } },
    TextPadding: { Bindings: { PaddingTop: formula } },
  },
};

const opaque: Item = {
  kind: 'Opaque',
  props: { $type: 'Some.FutureItem', Name: 'future', Bindings: { Left: {} } },
};

describe('itemType', () => {
  it('is the kind of an item the model understands', () => {
    expect(itemType(text)).toBe('TextItem');
  });

  it('shows the raw $type of an unsupported item', () => {
    expect(itemType(opaque)).toBe('unsupported: Some.FutureItem');
    expect(itemType({ kind: 'Opaque', props: {} })).toBe('unsupported: no $type');
  });
});

describe('itemName', () => {
  it('reads the name of any item, unsupported ones included', () => {
    expect(itemName(text)).toBe('Gear');
    expect(itemName(opaque)).toBe('future');
    expect(itemName({ kind: 'Opaque', props: { Name: 3 } })).toBeUndefined();
  });
});

describe('keyProperties', () => {
  it('lists only the key properties the file sets, in a fixed order', () => {
    expect(keyProperties(text)).toEqual(['Left: 10', 'Top: 20', 'Width: 100', 'Text: "N"']);
  });

  it('lists kind-specific properties', () => {
    const widget: Item = {
      kind: 'WidgetItem',
      props: { $type: T('WidgetItem'), FileName: 'Setting.djson', Visible: false },
    };
    expect(keyProperties(widget)).toEqual(['Visible: false', 'FileName: "Setting.djson"']);
  });

  it('lists nothing for an unsupported item', () => {
    expect(keyProperties(opaque)).toEqual([]);
  });
});

describe('bindingCount', () => {
  it('counts the bindings of the item, its BorderStyle and its TextPadding', () => {
    expect(bindingCount(text)).toBe(4);
  });

  it('is 0 for an item without bindings', () => {
    expect(bindingCount({ kind: 'RectangleItem', props: { $type: T('RectangleItem') } })).toBe(0);
  });

  it('is null for an unsupported item', () => {
    expect(bindingCount(opaque)).toBeNull();
  });
});

describe('childItems', () => {
  it('returns the children of layers and groups only', () => {
    const layer: Item = { kind: 'Layer', props: { $type: T('Layer'), Childrens: [text] } };
    expect(childItems(layer)).toEqual([text]);
    expect(childItems(text)).toEqual([]);
    expect(childItems({ kind: 'Opaque', props: { Childrens: [{ Name: 'raw' }] } })).toEqual([]);
  });
});
