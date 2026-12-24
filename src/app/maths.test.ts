import { describe, expect, it } from 'vitest';
import { evaluateMaths } from './maths';

describe('evaluateMaths', () => {
  it.each([
    ['100', 100],
    [' 100+20 ', 120],
    ['2+3*4', 14],
    ['(2+3)*4', 20],
    ['10-4-3', 3],
    ['8/4/2', 1],
    ['-5', -5],
    ['10*-2', -20],
    ['1,5*2', 3],
    ['.5 + 1.', 1.5],
    ['0.1+0.2', 0.3],
  ])('reads %s', (text, value) => {
    expect(evaluateMaths(text)).toBe(value);
  });

  it.each(['', ' ', 'abc', '1+', '(1', '1)', '1 2', '1..2', '1.000,5', '2^3', '1e3', '1/0', '()'])(
    'refuses %j',
    (text) => {
      expect(evaluateMaths(text)).toBeUndefined();
    },
  );
});
