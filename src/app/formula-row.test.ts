import { describe, expect, it } from 'vitest';
import { double, int32 } from '../formula/values';
import type { BindingResult } from '../live/item-inspection';
import { rowValue } from './formula-row';
import { shownResult, shownScreenResult } from './item-inspection';

const setting = (found: Omit<BindingResult, 'problems'>, colour = false) =>
  rowValue(shownResult({ ...found, problems: [] }), [], colour);

const plain = (text: string) => ({ text, swatch: null, failure: null, tooltip: text });

describe('rowValue', () => {
  it('shows a text without quotes', () => {
    expect(setting({ result: 'speed', value: 'speed' })).toEqual(plain('speed'));
  });

  it('shows a number as the setting holds it, not as the formula gave it', () => {
    expect(setting({ result: double(84), value: 84 })).toEqual(plain('84'));
    expect(setting({ result: double(2.5), value: 2 })).toEqual(plain('2'));
  });

  it('shows a yes/no setting as Yes or No', () => {
    expect(setting({ result: double(1), value: true })).toEqual(plain('Yes'));
    expect(setting({ result: false, value: false })).toEqual(plain('No'));
  });

  it('shows a colour setting as #AARRGGBB with its swatch, also from a brush', () => {
    const red = { ...plain('#FFFF0000'), swatch: '#FFFF0000' };
    expect(setting({ result: 'Red', value: '#FFFF0000' }, true)).toEqual(red);
    const brush = { SolidColorBrush: { '@Color': '#FFFF0000' } };
    expect(setting({ result: 'Red', value: brush }, true)).toEqual(red);
    expect(setting({ result: '#FFFF0000', value: '#FFFF0000' })).toEqual(plain('#FFFF0000'));
  });

  it('shows the text a format code writes', () => {
    expect(setting({ result: int32(84), value: '84.0 km/h', format: '0.0' })).toEqual(
      plain('84.0 km/h'),
    );
  });

  it('puts a text of several lines on one, and keeps the lines in the tooltip', () => {
    expect(setting({ result: 'one\r\ntwo', value: 'one\r\ntwo' })).toEqual({
      ...plain('one two'),
      tooltip: 'one\r\ntwo',
    });
  });

  it('shows the value a failed formula leaves, with the reason', () => {
    const result = shownResult({ value: '84', problems: ['formula error: Null operand'] });
    expect(rowValue(result, [], false)).toEqual({
      text: '84',
      swatch: null,
      failure: 'formula error: Null operand',
      tooltip: 'formula error: Null operand',
    });
  });

  it('is empty for a result the setting cannot take and no value to keep', () => {
    const result = shownResult({ result: 'abc', problems: ['"abc" is not a colour'] });
    expect(rowValue(result, [], true)).toEqual({
      text: '',
      swatch: null,
      failure: '"abc" is not a colour',
      tooltip: '"abc" is not a colour',
    });
  });

  it('shows the written value a setting keeps while its formula has never given one', () => {
    const result = shownResult({ result: 'abc', problems: ['"abc" is not a number'] });
    expect(rowValue(result, [], false, 20).text).toBe('20');
    expect(rowValue(null, ['JavaScript formulas are not supported'], false, true).text).toBe('Yes');
    // Without a failure the written value is not what the setting gets.
    expect(rowValue(null, [], false, 20).text).toBe('');
  });

  it("gives the frame's problems for a formula that never computed", () => {
    expect(rowValue(null, [], false)).toEqual(plain(''));
    expect(rowValue(null, ['JavaScript formulas are not supported'], false)).toMatchObject({
      text: '',
      failure: 'JavaScript formulas are not supported',
    });
  });

  it("shows a value that is no setting's as it is, and nothing for null", () => {
    expect(setting({ result: 'Bob' })).toEqual(plain('Bob'));
    expect(setting({ result: double(1.5) })).toEqual(plain('1.5'));
    expect(setting({ result: true })).toEqual(plain('true'));
    expect(setting({ result: null })).toEqual(plain(''));
  });

  it('shows what a screen gets from its formula: on or off', () => {
    const on = shownScreenResult({ result: int32(3), value: true, problems: [] });
    expect(rowValue(on, [], false)).toEqual(plain('Yes'));
    const failed = shownScreenResult({ value: false, problems: ['formula error; off'] });
    expect(rowValue(failed, [], false)).toMatchObject({
      text: 'No',
      failure: 'formula error; off',
    });
  });
});
