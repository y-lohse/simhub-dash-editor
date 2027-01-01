import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { evaluateFormula } from '../formula/evaluate-formula';
import { parseFormula } from '../formula/parse-formula';
import { isProblem } from '../formula/values';
import { convertResult } from '../live/convert-result';
import { parseDjson } from '../model/parse-djson';
import { testFormulaContext } from '../formula/test-fixtures/formula-context';
import { isBindable, isColourSetting, startingFormula, takesFormat } from './formula-target';
import type { SettingKey } from '../model/item-settings';
import type { PropertyType } from '../live/bindable-properties';

function textItem(keys: Record<string, unknown>) {
  const $type = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins';
  const json = JSON.stringify({ Screens: [{ Items: [{ $type, ...keys }] }] });
  const result = parseDjson(strToU8(json), 'Test.djson');
  const item = result.ok ? result.value.Screens?.[0]?.Items?.[0] : undefined;
  if (item === undefined) throw new Error('No item');
  return item;
}

/** What the starting formula of the written value gives the setting. */
function computed(key: SettingKey, value: unknown, type: PropertyType) {
  const [parent = '', name] = key.split('.');
  const item = textItem(name === undefined ? { [parent]: value } : { [parent]: { [name]: value } });
  const source = startingFormula(item, key);
  const parsed = parseFormula(source);
  if ('error' in parsed) throw new Error(`${source}: ${parsed.error.message}`);
  const result = evaluateFormula(parsed, testFormulaContext());
  if ('error' in result || isProblem(result.value)) throw new Error(`${source} does not compute`);
  return { source, ...convertResult(result.value, type, undefined) };
}

describe('startingFormula', () => {
  it.each([
    ['speed', "'speed'"],
    ["it's", "'it\\'s'"],
    ['say "hi"', `'say "hi"'`],
    ['a\\b\\', "'a\\\\b\\\\'"],
    ['one\r\ntwo\n\tthree', "'one\\r\\ntwo\\n\\tthree'"],
    ['bell\u0007', "'bell\\u0007'"],
    ['é 🏁 [x] #1#', "'é 🏁 [x] #1#'"],
  ])('writes the text %j as %s, which gives it back', (value, source) => {
    expect(computed('Text', value, 'string')).toEqual({ source, value });
  });

  it.each([
    [5, '5.0'],
    [-3, '-3.0'],
    [0, '0.0'],
    [0.1, '0.1'],
    [-12.75, '-12.75'],
    [1e21, '1e+21'],
    [1e-7, '1e-7'],
  ])('writes the number %d as %s, which gives it back', (value, source) => {
    expect(computed('Left', value, 'double')).toEqual({ source, value });
  });

  it('gives whole-number settings their number back', () => {
    expect(computed('BorderStyle.BorderTop', 2, 'int')).toEqual({ source: '2.0', value: 2 });
    expect(computed('BlinkDelay', 250, 'int')).toEqual({ source: '250.0', value: 250 });
  });

  it('writes true and false, and a colour as text', () => {
    expect(computed('Visible', true, 'bool')).toEqual({ source: 'true', value: true });
    expect(computed('Visible', false, 'bool')).toEqual({ source: 'false', value: false });
    expect(computed('TextColor', '#80FF0000', 'Color')).toEqual({
      source: "'#80FF0000'",
      value: '#80FF0000',
    });
  });

  it('is empty for a value that is missing, empty or of the wrong type', () => {
    expect(startingFormula(textItem({}), 'Text')).toBe('');
    expect(startingFormula(textItem({}), 'Opacity')).toBe('');
    expect(startingFormula(textItem({}), 'BorderStyle.BorderColor')).toBe('');
    expect(startingFormula(textItem({ Text: '' }), 'Text')).toBe('');
    expect(startingFormula(textItem({ Left: 'wide' }), 'Left')).toBe('');
  });
});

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
