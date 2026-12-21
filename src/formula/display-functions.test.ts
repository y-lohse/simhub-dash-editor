import { describe, expect, it } from 'vitest';
import { evaluateFormula } from './evaluate-formula';
import { parseFormula } from './parse-formula';
import { testFormulaContext } from './test-fixtures/formula-context';
import { double, int32, single, type FormulaValue } from './values';

const inputs = new Map<string, FormulaValue>([
  ['single.value', single(1.25)],
  ['decimal.value', { kind: 'decimal', coefficient: 125n, scale: 2 }],
  ['duration.value', { kind: 'timespan', ticks: 52_509_999n }],
]);

function evaluate(source: string) {
  const parsed = parseFormula(source);
  if ('error' in parsed) throw new Error(parsed.error.message);
  return evaluateFormula(parsed, testFormulaContext({ lookup: (name) => inputs.get(name) }));
}

describe('display and text formula functions', () => {
  it.each<[string, FormulaValue]>([
    ["format(12.345, '0.00')", '12.35'],
    ["format(12.345, '0.00', true)", '+12.35'],
    ["format(12.345, '0.00', false)", '12.35'],
    ["format(-0.001, '0.00', true)", '-0.00'],
    ["format(-7, '0;(0)', true)", '(7)'],
    ["format(0, '0.00', true)", '+0.00'],
    ["format(12345678901, '0', true)", '+12345678901'],
    ["format([single.value], '0.00', true)", '1.25'],
    ["format([decimal.value], '0.00', true)", '+1.25'],
    ["format(true, '0.00', true)", 'True'],
    ["format('hello', '0.00', true)", 'hello'],
    ["format(#2025-02-04#, 'yyyy/MM/dd', true)", '2025/02/04'],
    [String.raw`format([duration.value], 'ss\\.fff', true)`, '05.250'],
    ["format(1.0 / 0.0, '0.0', true)", 'Infinity'],
    ["format([missing], '0.00')", null],
    ['format(7, [missing], [missing])', '7'],
    ['isnull([missing])', true],
    ["isnull('')", false],
    ['isnull(0, unknown())', int32(0)],
    ['isnull([missing], false)', false],
    ['isnull([missing], [missing])', null],
    ["lcase('ABC dÉ')", 'abc dé'],
    ['lcase([missing])', ''],
    ["ucase('aBc dé')", 'ABC DÉ'],
    ['ucase(false)', 'FALSE'],
    ['ucase([missing])', ''],
    ["tcase('hELLO-WORLD déjà 2mIxEd ǆungla')", 'Hello-WORLD Déjà 2Mixed ǅungla'],
    [String.raw`tcase('o\'NEIL')`, "O'neil"],
    ['tcase([missing])', ''],
    ["left('abcdef', 1, 3)", 'bcd'],
    ["left('abcdef', 8, 2)", ''],
    ["left('abcdef', 3, 10)", 'def'],
    ["left('abcdef', -1, 2)", 'ab'],
    ["left('abcdef', 1, -2)", ''],
    ["left('abcdef', 1.5, 2.5)", 'cd'],
    ['left([missing], 0, 2)', ''],
    ["left('abc', [missing], [missing])", ''],
    ["right('abcdef', 1, 2)", 'de'],
    ["right('abcdef', 8, 2)", ''],
    ["right('abcdef', 1, 10)", 'abcde'],
    ["right('abcdef', -1, 2)", 'ef'],
    ["right('abcdef', 1, -2)", ''],
    ['right([missing], 0, 2)', ''],
    ['padleft(12.5, 7)', '   12.5'],
    ["padleft('longer', 2)", 'longer'],
    ['padleft([missing], 2)', '  '],
    ["padleft('a', [missing])", 'a'],
    ["replace('aa-AA-aa', 'aa', '$&')", '$&-AA-$&'],
    ["replace('aba', 'a', [missing])", 'b'],
    ["replace([missing], 'a', 'b')", ''],
    ['timespantoseconds(0)', null],
    ['timespantoseconds([missing])', null],
    ['timespantoseconds(#2025-02-04#)', null],
    ['timespantoseconds([duration.value])', double(5.2509999)],
    ['timespantoseconds(secondstotimespan(-1.2345))', double(-1.235)],
    ['secondstotimespan([missing])', null],
    ['secondstotimespan(1.2345)', { kind: 'timespan', ticks: 12_350_000n }],
    ["secondstotimespan('1.2344')", { kind: 'timespan', ticks: 12_340_000n }],
    ['secondstotimespan(-0.0004)', { kind: 'timespan', ticks: 0n }],
    ['toshorttime([missing], unknown())', null],
    ['toshorttime([duration.value], 3)', '5.250'],
    ['toshorttime([duration.value], 1, true)', '+5.2'],
    ['toshorttime([duration.value], 1, false, true)', '0:05.2'],
    ['toshorttime([duration.value], 1, false, false)', '5.2'],
    ['toshorttime([duration.value], -1)', '5'],
    ['toshorttime([duration.value], 9)', '5.2509999'],
    ['toshorttime(secondstotimespan(-65.25), 2, true)', '-1:05.25'],
    ['toshorttime(secondstotimespan(90061), 0)', '25:01:01'],
    ['toshorttime(secondstotimespan(0), 0, true)', '+0'],
    ['progress(10, 50, 25)', double(37.5)],
    ['progress(10, 50, 25, 10)', double(30)],
    ['progress(10, 50, 22, 10)', double(30)],
    ['progress(10, 50, 50, 7)', double(100)],
    ['progress(10, 50, 5)', double(0)],
    ['progress(10, 50, 55)', double(100)],
    ['progress(50, 10, 25)', double(62.5)],
    ['progress(-1e308, 1e308, 0)', double(50)],
    ['progress(0, 50, [missing])', double(0)],
    ["compareversions('1.10', '1.2')", int32(1)],
    ["compareversions('1.2', '1.2.0')", int32(-1)],
    ["compareversions('1.2.0.03', '1.2.0.3')", int32(0)],
    ["compareversions('1.2.0.4', '1.2.0.3')", int32(1)],
    ["compareversions('1.2.0', '1.2.1')", int32(-1)],
  ])('%s returns %o', (formula, value) => {
    expect(evaluate(formula)).toEqual({ value });
  });

  it.each([
    ["format(1, '0', 'yes')", 'Sign flag'],
    ["format(1, '0', true, unknown())", 'Wrong argument count'],
    ["format(secondstotimespan(1), 'mm:ss')", 'Invalid temporal format'],
    ["left('a', 'x', 1)", 'Substring start and length'],
    ["right('a', 1, 2147483648)", 'Substring start and length'],
    ["padleft('a', -1)", 'Padding width'],
    ["padleft('a', 1000001)", 'Padding width'],
    ["replace('abc', '', 'd')", 'Replacement search text'],
    ["replace('abc', [missing], unknown())", 'Replacement search text'],
    ["secondstotimespan('x')", 'Invalid TimeSpan seconds'],
    ['secondstotimespan(0.0 / 0.0)', 'Invalid TimeSpan seconds'],
    ['secondstotimespan(1e308)', 'TimeSpan seconds outside range'],
    ['secondstotimespan(922337203686)', 'TimeSpan seconds outside range'],
    ['toshorttime(0, 1)', 'Short time requires'],
    ["toshorttime([duration.value], 'x')", 'Time decimals'],
    ["toshorttime([duration.value], 1, 'x')", 'Time flags'],
    ["toshorttime([duration.value], 1, true, 'x')", 'Time flags'],
    ['toshorttime([duration.value], 1, true, true, unknown())', 'Wrong argument count'],
    ['progress(0, 0, 5)', 'Progress endpoints'],
    ['progress(0, 10, 5, 0)', 'Progress steps'],
    ["progress('x', 10, 5)", 'Progress requires finite numbers'],
    ['progress(0, 1.0 / 0.0, 5)', 'Progress requires finite numbers'],
    ["progress(0, 10, 'x')", 'Progress requires finite numbers'],
    ["compareversions([missing], '1.2')", 'Versions must have'],
    ["compareversions('1', '1.2')", 'Versions must have'],
    ["compareversions('1.2', '1.-2')", 'Versions must have'],
    ["compareversions('1.2.3.4.5', '1.2')", 'Versions must have'],
    ["compareversions('1.2147483648', '1.2')", 'Versions must have'],
  ])('%s reports %s', (formula, reason) => {
    const result = evaluate(formula);
    expect('error' in result && result.error.position).toBe(0);
    expect('error' in result && result.error.reason).toContain(reason);
  });
});
