import { describe, expect, it } from 'vitest';
import { evaluateFormula } from './evaluate-formula';
import { parseFormula } from './parse-formula';
import { testFormulaContext } from './test-fixtures/formula-context';

function evaluate(source: string) {
  const parsed = parseFormula(source);
  if ('error' in parsed) throw new Error(`Test formula did not parse: ${parsed.error.message}`);
  return evaluateFormula(parsed, testFormulaContext());
}

const c1 = "'#10401002'";
const c2 = "'#b0e06208'";
const c3 = "'#F0209020'";

describe.each(['MapTwoColors', 'createtwocolorsgradient'])('%s', (name) => {
  it.each([
    ['start', 2, 2, 6, '#10401002'],
    ['end', 6, 2, 6, '#B0E06208'],
    ['middle', 4, 2, 6, '#60903905'],
    ['quarter: 36.5 rounds down and 3.5 rounds up', 3, 2, 6, '#38682404'],
    ['three quarters', 5, 2, 6, '#88B84E06'],
    ['below', 1, 2, 6, '#10401002'],
    ['above', 7, 2, 6, '#B0E06208'],
    ['descending quarter', 5, 6, 2, '#38682404'],
    ['descending below', 1, 6, 2, '#B0E06208'],
    ['descending above', 7, 6, 2, '#10401002'],
    ['equal, at the endpoint', 2, 2, 2, '#10401002'],
    ['equal, above the endpoint', 3, 2, 2, '#10401002'],
  ])('%s', (_case, value, min, max, expected) => {
    expect(evaluate(`${name}(${[value, min, max, c1, c2].join(', ')})`)).toEqual({
      value: expected,
    });
  });

  it('accepts numeric text and WPF colour text', () => {
    expect(evaluate(`${name}('0.5', 0, 1, 'sc#1, 0, 0', 'transparent')`)).toEqual({
      value: '#80FF8080',
    });
  });

  it('rejects an invalid colour even at a clamped endpoint', () => {
    expect(evaluate(`${name}(-1, 0, 1, 'red', 'not-a-colour')`)).toEqual({
      error: { position: 0, reason: `${name.toLowerCase()}: argument 5 must be valid colour text` },
    });
  });

  it('rejects non-finite numeric input', () => {
    expect(evaluate(`${name}(1 / 0, 0, 1, 'red', 'blue')`)).toEqual({
      error: {
        position: 0,
        reason: `${name.toLowerCase()}: argument 1 must convert to a finite number`,
      },
    });
  });

  it('blends across finite endpoints whose distance overflows', () => {
    expect(evaluate(`${name}(0, -1.7e308, 1.7e308, ${c1}, ${c2})`)).toEqual({ value: '#60903905' });
  });
});

describe.each(['mapthreecolors', 'CreateThreeColorsGradient'])('%s', (name) => {
  it.each([
    ['start', 2, 2, 6, 18, '#10401002'],
    ['end', 18, 2, 6, 18, '#F0209020'],
    ['middle stop', 6, 2, 6, 18, '#B0E06208'],
    ['middle of the entire range', 10, 2, 6, 18, '#C5A07110'],
    ['quarter of the first segment with midpoint rounding', 3, 2, 6, 18, '#38682404'],
    ['middle of the first segment', 4, 2, 6, 18, '#60903905'],
    ['middle of the second segment', 12, 2, 6, 18, '#D0807914'],
    ['below', 1, 2, 6, 18, '#10401002'],
    ['above', 19, 2, 6, 18, '#F0209020'],
    ['descending first segment', 17, 18, 14, 2, '#38682404'],
    ['descending second segment', 8, 18, 14, 2, '#D0807914'],
    ['descending below', 1, 18, 14, 2, '#F0209020'],
    ['descending above', 19, 18, 14, 2, '#10401002'],
    ['all bounds equal, at the endpoint', 2, 2, 2, 2, '#10401002'],
    ['all bounds equal, above the endpoint', 3, 2, 2, 2, '#10401002'],
    ['middle equals start: endpoint wins', 2, 2, 2, 14, '#10401002'],
    ['middle equals start: use the second segment', 8, 2, 2, 14, '#D0807914'],
    ['middle equals end: endpoint wins', 6, 2, 6, 6, '#F0209020'],
    ['middle equals end: use the first segment', 4, 2, 6, 6, '#60903905'],
  ])('%s', (_case, value, min, mid, max, expected) => {
    expect(evaluate(`${name}(${[value, min, mid, max, c1, c2, c3].join(', ')})`)).toEqual({
      value: expected,
    });
  });

  it('rejects an invalid middle colour even at a clamped endpoint', () => {
    expect(evaluate(`${name}(-1, 0, 1, 2, 'red', 42, 'blue')`)).toEqual({
      error: { position: 0, reason: `${name.toLowerCase()}: argument 6 must be valid colour text` },
    });
  });

  it('rejects an out-of-order middle stop', () => {
    expect(evaluate(`${name}(1, 2, 3, 0, 'red', 'green', 'blue')`)).toEqual({
      error: {
        position: 0,
        reason: `${name.toLowerCase()}: middle bound must lie between the endpoints`,
      },
    });
  });
});
