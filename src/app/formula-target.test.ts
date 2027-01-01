import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { parseDjson } from '../model/parse-djson';
import { isBindable, isColourSetting, takesFormat } from './formula-target';

function textItem(keys: Record<string, unknown>) {
  const $type = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins';
  const json = JSON.stringify({ Screens: [{ Items: [{ $type, ...keys }] }] });
  const result = parseDjson(strToU8(json), 'Test.djson');
  const item = result.ok ? result.value.Screens?.[0]?.Items?.[0] : undefined;
  if (item === undefined) throw new Error('No item');
  return item;
}

describe('isBindable', () => {
  it('follows what SimHub binds, in sub-objects too', () => {
    expect(isBindable('TextItem', 'Name')).toBe(true);
    expect(isBindable('TextItem', 'BorderStyle.BorderTop')).toBe(true);
    expect(isBindable('GroupItem', 'ChildsMargin.MarginTop')).toBe(true);
    expect(isBindable('TextItem', 'HorizontalAlignment')).toBe(false);
    expect(isBindable('RectangleItem', 'Text')).toBe(false);
    expect(isBindable('Opaque', 'Name')).toBe(false);
  });
});

describe('what the formula editor offers besides the text', () => {
  it('is a format code for a formula that gives a text only', () => {
    expect(takesFormat(textItem({}), 'Text')).toBe(true);
    expect(takesFormat(textItem({}), 'Left')).toBe(false);
    const scaled = textItem({ Bindings: { Text: { Mode: 4 } } });
    expect(takesFormat(scaled, 'Text')).toBe(false);
  });

  it('is a colour scale for colours only, those of a border included', () => {
    expect(isColourSetting('TextItem', 'TextColor')).toBe(true);
    expect(isColourSetting('RectangleItem', 'BorderStyle.BorderColor')).toBe(true);
    expect(isColourSetting('RectangleItem', 'Left')).toBe(false);
  });
});
