import { describe, expect, it } from 'vitest';
import { double, int32 } from '../formula/values';
import { formatLiveValue, refreshText, shownResult } from './item-inspection';

describe('shownResult', () => {
  it('shows the result alone when the value says the same', () => {
    expect(shownResult({ result: double(84), value: '84', problems: [] })).toEqual({
      result: '84',
      type: 'number',
      value: null,
      on: null,
      number: 84,
      problems: [],
    });
    expect(shownResult({ result: '#FFFF0000', value: '#FFFF0000', problems: [] }).value).toBeNull();
    expect(shownResult({ result: true, value: true, problems: [] }).value).toBeNull();
    expect(shownResult({ result: double(0.5), value: 0.5, problems: [] }).value).toBeNull();
  });

  it('shows the value too when formatting, converting or a colour scale changed it', () => {
    expect(shownResult({ result: double(84), value: '84.0', problems: [] }).value).toBe('"84.0"');
    expect(shownResult({ result: 'Red', value: '#FFFF0000', problems: [] }).value).toBe(
      '"#FFFF0000"',
    );
    expect(shownResult({ result: int32(3000), value: '#FF00FF00', problems: [] })).toEqual({
      result: '3000',
      type: 'number',
      value: '"#FF00FF00"',
      on: null,
      number: 3000,
      problems: [],
    });
  });

  it('says whether a boolean property is on, also one the result does not equal', () => {
    expect(shownResult({ result: double(1), value: true, problems: [] }).on).toBe(true);
    expect(shownResult({ value: false, problems: ['formula error'] }).on).toBe(false);
    expect(shownResult({ result: 'x', problems: [] }).on).toBeNull();
  });

  it('shows the text a format code writes, also when it reads like the result', () => {
    const shown = shownResult({ result: int32(84), value: '84', problems: [], format: '0' });
    expect(shown.value).toBe('"84"');
    expect(shown.format).toEqual({ problem: null, reason: null });
  });

  it('names the listed problem that a code it cannot apply already says', () => {
    const problem = 'FormatString "q": Invalid TimeSpan format: q';
    const result = { kind: 'timespan', ticks: 1n } as const;
    expect(shownResult({ result, value: 'kept', problems: [problem], format: 'q' }).format).toEqual(
      { problem: 'Not a valid format code for a duration.', reason: problem },
    );
  });

  it('shows a failed formula as its problems and the value kept', () => {
    expect(shownResult({ value: '84', problems: ['formula error at 0: Null operand'] })).toEqual({
      result: null,
      type: null,
      value: '"84"',
      on: null,
      number: null,
      problems: ['formula error at 0: Null operand'],
    });
    expect(
      shownResult({ result: null, problems: ['the result is null, which is not a number'] }),
    ).toEqual({
      result: 'null',
      type: 'nothing',
      value: null,
      on: null,
      number: null,
      problems: ['the result is null, which is not a number'],
    });
  });
});

describe('formatLiveValue', () => {
  it('quotes text, writes numbers and booleans, and a brush as its colour', () => {
    expect(formatLiveValue('a')).toBe('"a"');
    expect(formatLiveValue(1.5)).toBe('1.5');
    expect(formatLiveValue(false)).toBe('false');
    expect(formatLiveValue({ SolidColorBrush: { '@Color': '#FF112233' } })).toBe('"#FF112233"');
    expect(formatLiveValue({ LinearGradientBrush: {} })).toBe('{"LinearGradientBrush":{}}');
  });
});

describe('refreshText', () => {
  it('says whether a refresh limit applies and which one kept the item', () => {
    expect(refreshText({ limited: false, keptBy: null })).toBe('No refresh limit.');
    expect(refreshText({ limited: true, keptBy: null })).toBe(
      'Computed on the last frame (refresh limited).',
    );
    expect(refreshText({ limited: true, keptBy: 'item' })).toBe(
      'Kept by its refresh limit on the last frame.',
    );
    expect(refreshText({ limited: true, keptBy: 'container' })).toMatch(/containing item/);
    expect(refreshText({ limited: true, keptBy: 'screen' })).toMatch(/screen/);
  });
});
