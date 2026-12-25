import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { serializeDjson } from './export-djson';
import { formulaBinding, withFormatString, withFormula, withoutFormula } from './edit-formula';
import { parseDjson } from './parse-djson';
import type { Dashboard, Item } from './dashboard';

const TEXT_ITEM = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins';

function parsed(keys: Record<string, unknown>): { dashboard: Dashboard; item: Item } {
  const json = JSON.stringify({ Screens: [{ Items: [{ $type: TEXT_ITEM, ...keys }] }] });
  const result = parseDjson(strToU8(json), 'Test.djson');
  const item = result.ok ? result.value.Screens?.[0]?.Items?.[0] : undefined;
  if (!result.ok || item === undefined) throw new Error('No item');
  return { dashboard: result.value, item };
}

/** The item as export writes it, as text so that key order counts. */
function written(dashboard: Dashboard, item: Item): string {
  const Screens = [{ ...dashboard.Screens?.[0], Items: [item] }];
  const text = serializeDjson({ ...dashboard, Screens });
  const start = text.indexOf('"Items"');
  return text.slice(start);
}

const binding = (Expression: string) => ({ Formula: { Expression }, Mode: 2 });

describe('adding and removing a formula', () => {
  it.each([
    ['without bindings', { Text: 'a', Left: 1 }],
    ['with an empty Bindings the file has', { Bindings: {}, Text: 'a' }],
    ['with other bindings', { Bindings: { Left: binding('1') }, Text: 'a' }],
    ['with a sub-object', { BorderStyle: { BorderTop: 2 }, Text: 'a' }],
    ['with an empty sub-object the file has', { BorderStyle: {}, TextPadding: {}, Text: 'a' }],
    ['with an empty Bindings in a sub-object', { BorderStyle: { Bindings: {} }, Text: 'a' }],
    ['with a wrongly typed Bindings', { Bindings: 5, Text: 'a' }],
    ['with a wrongly typed binding', { Bindings: { Text: 5, Left: binding('1') } }],
    ['with a wrongly typed sub-object', { BorderStyle: 'x', TextPadding: null, Text: 'a' }],
  ])('leaves an item %s as it was', (_, keys) => {
    for (const property of ['Text', 'BorderStyle.BorderTop', 'TextPadding.PaddingLeft']) {
      const { dashboard, item } = parsed(keys);
      const before = written(dashboard, item);
      const added = withFormula(item, property, '1');
      expect(formulaBinding(added, property)?.props).toEqual(binding('1'));
      const removed = withoutFormula(withFormula(added, property, '2'), property);
      expect(written(dashboard, removed)).toBe(before);
    }
  });

  it('removes what it made, whichever of two formulas goes first', () => {
    const { dashboard, item } = parsed({ Text: 'a' });
    const both = withFormula(
      withFormula(item, 'BorderStyle.BorderTop', '1'),
      'BorderStyle.BorderLeft',
      '2',
    );
    const none = withoutFormula(
      withoutFormula(both, 'BorderStyle.BorderTop'),
      'BorderStyle.BorderLeft',
    );
    expect(written(dashboard, none)).toBe(written(dashboard, item));
  });

  it('writes a Mode 2 binding, also in a sub-object the item lacks', () => {
    const { dashboard, item } = parsed({ Text: 'a' });
    const added = withFormula(item, 'BorderStyle.BorderTop', '2.0');
    const expected = parsed({
      Text: 'a',
      BorderStyle: { Bindings: { BorderTop: binding('2.0') } },
    });
    expect(written(dashboard, added)).toBe(written(expected.dashboard, expected.item));
  });
});

describe('the format code of a formula', () => {
  const text = (FormatString?: unknown) => ({
    Bindings: {
      Text: {
        Formula: { Expression: '1' },
        ...(FormatString === undefined ? {} : { FormatString }),
        Mode: 2,
      },
    },
  });
  const expectWritten = (keys: Record<string, unknown>, dashboard: Dashboard, item: Item) => {
    const expected = parsed(keys);
    expect(written(dashboard, item)).toBe(written(expected.dashboard, expected.item));
  };

  it('changes in place and goes with its key when emptied', () => {
    const { dashboard, item } = parsed(text('0'));
    expectWritten(text('0.0'), dashboard, withFormatString(item, 'Text', '0.0'));
    expectWritten(text(), dashboard, withFormatString(item, 'Text', ''));
  });

  it('is added after the other keys', () => {
    const { dashboard, item } = parsed(text());
    expectWritten(
      { Bindings: { Text: { Formula: { Expression: '1' }, Mode: 2, FormatString: '0' } } },
      dashboard,
      withFormatString(item, 'Text', '0'),
    );
  });

  it.each([
    ['an empty code the file has', text(''), ''],
    ['the code it has', text('0'), '0'],
    ['no formula', { Text: 'a' }, '0'],
  ])('leaves the item as it is with %s', (_, keys, code) => {
    const { item } = parsed(keys);
    expect(withFormatString(item, 'Text', code)).toBe(item);
  });

  it('writes back a wrongly typed code of the file once a typed one is emptied', () => {
    const { dashboard, item } = parsed(text(5));
    const emptied = withFormatString(withFormatString(item, 'Text', '0'), 'Text', '');
    expectWritten(text(5), dashboard, emptied);
  });
});

describe('changing a formula', () => {
  const full = {
    Bindings: {
      Text: {
        TargetPropertyName: 'Text',
        FormatString: '0',
        Formula: { Extra: [1], Expression: '1', PreExpression: 'var a;' },
        Mode: 2,
      },
    },
    BackgroundColor: '#FF000000',
  };

  it('keeps every other key and the key order', () => {
    const { dashboard, item } = parsed(full);
    const changed = withFormula(item, 'Text', '2');
    expect(written(dashboard, changed)).toBe(
      written(dashboard, item).replace('"Expression":"1"', '"Expression":"2"'),
    );
  });

  it('keeps a colour ramp a colour ramp', () => {
    const ramp = { Formula: { Expression: '1' }, StartColor: '#FF000000', Mode: 4 };
    const { item } = parsed({ Bindings: { BackgroundColor: ramp } });
    const changed = withFormula(item, 'BackgroundColor', '2');
    expect(formulaBinding(changed, 'BackgroundColor')).toEqual({
      kind: 'ColorGradient',
      props: { ...ramp, Formula: { Expression: '2' } },
    });
  });

  it('returns the item itself when nothing changes', () => {
    const { item } = parsed(full);
    expect(withFormula(item, 'Text', '1')).toBe(item);
    expect(withoutFormula(item, 'Left')).toBe(item);
  });

  it('leaves a binding of an unknown Mode alone, but can remove it', () => {
    const { item } = parsed({ Bindings: { Text: { Mode: 9 } } });
    expect(withFormula(item, 'Text', '2')).toBe(item);
    expect(formulaBinding(withoutFormula(item, 'Text'), 'Text')).toBeUndefined();
  });
});
