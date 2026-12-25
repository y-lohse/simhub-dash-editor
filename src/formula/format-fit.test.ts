import { describe, expect, it } from 'vitest';
import { formatProblem } from './format-fit';
import { double, int32, type FormulaValue } from './values';

const speed = double(84.35);
const gear = int32(3);
const lap: FormulaValue = { kind: 'timespan', ticks: 834_567_000n };
const now: FormulaValue = { kind: 'date', ticks: 639_000_000_000_000_000n };

describe('formatProblem', () => {
  it.each<[FormulaValue, string]>([
    [speed, ''],
    [speed, '0.0'],
    [speed, 'N2'],
    [speed, '0 km/h'],
    [speed, "'PIT'"],
    [speed, "0;-0;'none'"],
    [speed, "'+';'-'"],
    // Currency for a number, the usual form for a duration.
    [speed, 'c'],
    [speed, 'g'],
    [gear, 'D2'],
    [speed, 'R'],
    [lap, 'mm\\:ss\\.fff'],
    [lap, 'c'],
    [lap, "'--'"],
    [now, 'HH:mm'],
    [now, 'd'],
    ['text', ''],
    [null, ''],
  ])('accepts what the evaluator writes: %o with %s', (value, code) => {
    expect(formatProblem(value, code)).toBeNull();
  });

  it.each<[FormulaValue, string, string]>([
    [speed, 'q', 'Not a valid format code for a number.'],
    [speed, 'mm\\', 'Not a valid format code for a number.'],
    [lap, 'q', 'Not a valid format code for a duration.'],
    [now, 'q', 'Not a valid format code for a date.'],
  ])('says that %o has no code %s', (value, code, message) => {
    expect(formatProblem(value, code)).toBe(message);
  });

  it.each<[FormulaValue, string, string]>([
    [speed, 'mm\\:ss\\.fff', 'Does not fit a number: this is a duration or date code.'],
    [speed, 'hh', 'Does not fit a number: this is a duration or date code.'],
    [speed, 't', 'Does not fit a number: this is a duration or date code.'],
    // A colon alone is a date's separator; a duration needs it escaped.
    [lap, 'mm:ss', 'Does not fit a duration: this is a date code.'],
    [lap, '0.0', 'Does not fit a duration: this is a number code.'],
    [lap, 'N1', 'Does not fit a duration: this is a number code.'],
    [now, '0.0', 'Does not fit a date: this is a number code.'],
    [speed, 'D2', 'Only for whole numbers, and this number has decimals.'],
    [speed, 'X', 'Only for whole numbers, and this number has decimals.'],
    [gear, 'R', 'Only for numbers with decimals, and this is a whole number.'],
  ])('says that %o does not fit %s', (value, code, message) => {
    expect(formatProblem(value, code)).toBe(message);
  });

  it.each<[FormulaValue, string]>([
    ['P1', 'Not used: the result is text, which is written as it is.'],
    [true, 'Not used: the result is true or false, which is written as it is.'],
    [null, 'Not used: the formula gives no value now.'],
  ])('says that the code is ignored for %o', (value, message) => {
    expect(formatProblem(value, '0.0')).toBe(message);
  });
});
