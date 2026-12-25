import { describe, expect, it } from 'vitest';
import { evaluateFormula, type FormulaContext } from './evaluate-formula';
import { parseFormula } from './parse-formula';
import { testFormulaContext } from './test-fixtures/formula-context';
import type { FormulaValue } from './values';

const ints = (value: number): FormulaValue => ({ kind: 'int32', value });
const longs = (value: bigint): FormulaValue => ({ kind: 'int64', value });
const doubles = (value: number): FormulaValue => ({ kind: 'double', value });
const singles = (value: number): FormulaValue => ({ kind: 'single', value });
const decimals = (coefficient: bigint, scale = 0): FormulaValue => ({
  kind: 'decimal',
  coefficient,
  scale,
});
const dates = (ticks: bigint): FormulaValue => ({ kind: 'date', ticks });
const spans = (ticks: bigint): FormulaValue => ({ kind: 'timespan', ticks });

const properties = new Map<string, FormulaValue>([
  ['DataCorePlugin.GameData.Rpms', ints(4200)],
  ['DataCorePlugin.GameData.S', singles(7.5)],
  ['DataCorePlugin.GameData.Z', singles(0)],
  ['DataCorePlugin.GameData.L', longs(7n)],
  ['DataCorePlugin.GameData.L2', longs(2n)],
  ['DataCorePlugin.GameData.L0', longs(0n)],
  ['DataCorePlugin.GameData.High', longs(-9223372036854775808n)],
  ['DataCorePlugin.GameData.D', decimals(75n, 1)],
  ['DataCorePlugin.GameData.T', spans(9007199254740993n)],
  ['DataCorePlugin.GameData.U', spans(9007199254740992n)],
  ['variable.laptarget', ints(10)],
]);

const inputs = testFormulaContext({ lookup: (name: string) => properties.get(name) });

function evaluate(source: string, context: FormulaContext = inputs) {
  const parsed = parseFormula(source);
  if ('error' in parsed)
    throw new Error(`Test formula ${source} did not parse: ${parsed.error.message}`);
  return evaluateFormula(parsed, context);
}

function expectValue(source: string, expected: FormulaValue) {
  expect(evaluate(source)).toEqual({ value: expected });
}

describe('literals, input names and dates', () => {
  it.each([
    ['2147483647', ints(2147483647)],
    ['2147483648', longs(2147483648n)],
    ['-2147483648', longs(-2147483648n)],
    ['9223372036854775807', longs(9223372036854775807n)],
    ['000000000000000000000000002', ints(2)],
    ['.25e1', doubles(2.5)],
    ['2.0', doubles(2)],
    ["'a'", 'a'],
    ['false', false],
    ['[Rpms]', ints(4200)],
    ['[DataCorePlugin.GameData.Rpms]', ints(4200)],
    ['Rpms', ints(4200)],
    ['[rpms]', null],
    ['[datacoreplugin.GameData.Rpms]', null],
    ['Missing', null],
    ['[Variable.LapTarget]', ints(10)],
    ['[variable.unknown]', null],
    ['#0001-01-01#', dates(0n)],
    ['#01/02/1970#', dates(621356832000000000n)],
    ['#1970/01/02#', dates(621356832000000000n)],
    ['#1970-01#', dates(621355968000000000n)],
    ['#Thursday, January 1, 1970 12:00:00.0000001 AM#', dates(621355968000000001n)],
    ['#1 Jan 1970 12:00 PM#', dates(621356400000000000n)],
    ['#1970-01-01T02:00:00+02:00#', dates(621355968000000000n)],
    ['#1/1/70#', dates(621355968000000000n)],
    ['#9999-12-31T23:59:59.9999999Z#', dates(3155378975999999999n)],
  ] satisfies [string, FormulaValue][])('%s', expectValue);

  it('uses the supplied reference date for time-only and month/day literals', () => {
    const context = { ...inputs, referenceDate: 621356832000000000n };
    expect(evaluate('#1:00 AM#', context)).toEqual({ value: dates(621356868000000000n) });
    expect(evaluate('#1/3#', context)).toEqual({ value: dates(621357696000000000n) });
  });
});

describe('arithmetic', () => {
  it.each([
    ['7 / 2', doubles(3.5)],
    ['-7 / 2', doubles(-3.5)],
    ['7.0 / 2', doubles(3.5)],
    ['7 / 2.0', doubles(3.5)],
    ['2147483649 / 2', doubles(1073741824.5)],
    ['7 / L2', doubles(3.5)],
    ['6 / 3', doubles(2)],
    ['7 + 2', ints(9)],
    ['7 - 2', ints(5)],
    ['7 * 2', ints(14)],
    ['-7 % 2', ints(-1)],
    ['2147483647 + 1', ints(-2147483648)],
    ['65536 * 65536', ints(0)],
    ['9223372036854775807 + 1', longs(-9223372036854775808n)],
    ['9007199254740993 - 1', longs(9007199254740992n)],
    ['3 * 2147483648', longs(6442450944n)],
    ['2147483649 % 5', longs(4n)],
    ['5 % 2147483649', longs(5n)],
    ['7.5 + 2', doubles(9.5)],
    ['7 - 2.5', doubles(4.5)],
    ['7.5 * 2.0', doubles(15)],
    ['7.5 % 2', doubles(1.5)],
    ['L + 2.5', doubles(9.5)],
    ['7.5 - L2', doubles(5.5)],
    ['L * S', singles(52.5)],
    ['S + L2', singles(9.5)],
    ['S * 2', singles(15)],
    ['9 - S', singles(1.5)],
    ['S / 2', singles(3.75)],
    ['15 / S', singles(2)],
    ['S % 2', singles(1.5)],
    ['S + S', singles(15)],
    ['S + 2.5', doubles(10)],
    ['7.5 / S', doubles(1)],
    ['16777217 + Z', singles(16777216)],
    ['4611686293305294849 + Z', singles(4611686568183201792)],
    ['4611686293305294848 + Z', singles(4611686018427387904)],
    ['S - 16777217', singles(-16777208)],
    ['D + 2', decimals(95n, 1)],
    ['2 + D', decimals(95n, 1)],
    ['L - D', decimals(-5n, 1)],
    ['D * L2', decimals(150n, 1)],
    ['D / L2', decimals(375n, 2)],
    ['15 / D', decimals(2n)],
    ['D % 2', decimals(15n, 1)],
    ['D + D', decimals(150n, 1)],
    ['D - D', decimals(0n, 1)],
    ["1 + '2.5'", decimals(35n, 1)],
    ["'1.2' * '2.5'", decimals(300n, 2)],
    ["'0.1' - '0.03'", decimals(7n, 2)],
    ["'1' / 3", decimals(3333333333333333333333333333n, 28)],
    ["'1,234.5' % 1000", decimals(2345n, 1)],
    ["'79228162514264337593543950335' - 1", decimals(79228162514264337593543950334n)],
    ["'rpm: ' + 2.5", 'rpm: 2.5'],
    ["'rpm: ' + Missing", 'rpm: '],
    ["'x' + true", 'xTrue'],
    ["'x' + D", 'x7.5'],
    ["'x' + 9007199254740993", 'x9007199254740993'],
    ["'x' + #1970/01/01#", 'x01/01/1970 00:00:00'],
    ["'x' + T", 'x10424.23:58:45.4740993'],
    ['-2', ints(-2)],
    ['-L', longs(-7n)],
    ['-2.5', doubles(-2.5)],
    ['-S', singles(-7.5)],
    ['-D', decimals(-75n, 1)],
    ["-'1.5'", decimals(-15n, 1)],
  ] satisfies [string, FormulaValue][])('%s', expectValue);
});

describe('comparison, logic and bitwise operators', () => {
  it.each([
    ['7 = 7.0', true],
    ['7 != 7.0', false],
    ['7 < 7.0', false],
    ['7 <= 7.0', true],
    ['7 > 7.0', false],
    ['7 >= 7.0', true],
    ['7 != 8', true],
    ['7 < 8', true],
    ['7 <= 6', false],
    ['7 > 6', true],
    ['7 >= 8', false],
    ["2 > '10'", true],
    ["2.0 > '10'", false],
    ["2 = '2.0'", false],
    ["2.0 = '2.0'", true],
    ["'a' < 'b'", true],
    ["'A' = 'a'", false],
    ['1 = true', true],
    ['false < true', true],
    ['2.0 != true', true],
    ["' TRUE ' = true", true],
    ['L = 7.49', true],
    ['L = 7.5', false],
    ['L2 > true', true],
    ["L = '07'", true],
    ['9007199254740993 > 9007199254740992', true],
    ['L < D', true],
    ['L2 < S', true],
    ['8 = S', true],
    ['S = 8', false],
    ['D > 7', true],
    ["D = '7.5'", true],
    ['D = 7.5', true],
    ['#2/29/2024# < #3/1/2024#', true],
    ['#1970-01-01T00:00:00.0000001# > #1/1/70#', true],
    ["#1/1/70# = '01/01/1970 00:00:00'", true],
    ['T > U', true],
    ['T = U', false],
    ['false and unknown()', false],
    ['true or unknown()', true],
    ['true and 1', true],
    ['false or 0', false],
    ['Missing or true', true],
    ['!Missing', true],
    ['!2', false],
    ["!' False '", true],
    ['Missing ? unknown() : 5', ints(5)],
    ['1 ? 7 : unknown()', ints(7)],
    ['5 & 3', ints(1)],
    ['5 | 3', ints(7)],
    ['5 ^ 3', ints(6)],
    ['5 << 3', ints(40)],
    ['5 >> 2', ints(1)],
    ['~5', ints(-6)],
    ['~Missing', ints(-1)],
    ['true | Missing', ints(1)],
    ['2.5 | 4', ints(6)],
    ['3.5 | 1', ints(5)],
    ['D & 15', ints(8)],
    ["'42' ^ 15", ints(37)],
    ['65535 << 16', ints(-65536)],
    ['1 << 33', ints(2)],
    ['L >> 1', ints(3)],
    ['~S', ints(-9)],
  ] satisfies [string, FormulaValue][])('%s', expectValue);
});

describe('built-in functions', () => {
  it.each([
    ['abs(-2)', decimals(2n)],
    ['abs(-9223372036854775807)', decimals(9223372036854775807n)],
    ['abs(-2.5)', decimals(25n, 1)],
    ['abs(Missing)', decimals(0n)],
    ['abs(-S)', decimals(75n, 1)],
    ["abs('1.50-')", decimals(150n, 2)],
    ['abs(true)', decimals(1n)],
    ['aCoS(0)', doubles(Math.PI / 2)],
    ['acos(1)', doubles(0)],
    ['asin(1)', doubles(Math.PI / 2)],
    ['atan(-1)', doubles(-Math.PI / 4)],
    ['asin(-1)', doubles(-Math.PI / 2)],
    ['atan(1)', doubles(Math.PI / 4)],
    ['ceiling(2.25)', doubles(3)],
    ['cos(0)', doubles(1)],
    ['cos(3.141592653589793)', doubles(-1)],
    ['exp(0)', doubles(1)],
    ['floor(-2.25)', doubles(-3)],
    ['ieeeremainder(7, 2)', doubles(-1)],
    ['ieeeremainder(5, 2)', doubles(1)],
    ['ieeeremainder(-7, 2)', doubles(1)],
    ['ieeeremainder(-4, 2)', doubles(-0)],
    ['IF(true, 5, unknown())', ints(5)],
    ['if(false, 1 % 0, 5.0)', doubles(5)],
    ["in(2.0, 3, '2', unknown())", true],
    ['in(2, 1, 3)', false],
    ['log(8, 2)', doubles(3)],
    ['log10(100)', doubles(2)],
    ['pow(2, 10)', doubles(1024)],
    ['max(0, 2.6)', ints(3)],
    ['max(0.0, 2.6)', doubles(2.6)],
    ['max(0.0, round(-0.25, 0))', doubles(-0)],
    ['min(0.0, round(-0.25, 0))', doubles(-0)],
    ['max(0, 2.5)', ints(2)],
    ['min(0, -2.6)', ints(-3)],
    ['min(0.0, -2.6)', doubles(-2.6)],
    ['min(0, -2.5)', ints(-2)],
    ['max(L, 8.6)', longs(9n)],
    ['min(L, 1.6)', longs(2n)],
    ['max(S, 8)', singles(8)],
    ['min(S, 1)', singles(1)],
    ['max(D, 8)', decimals(8n)],
    ['min(D, 1.5)', decimals(15n, 1)],
    ["max('0', '2.7')", decimals(27n, 1)],
    ["max(0, '2.7')", ints(3)],
    ['max(Missing, S)', singles(7.5)],
    ['min(S, Missing)', singles(7.5)],
    ['max(Missing, Missing)', null],
    ['max(0, true)', ints(1)],
    ['min(1.0, false)', doubles(0)],
    ['round(2.5, 0)', doubles(2)],
    ['round(3.5, 0)', doubles(4)],
    ['round(-3.5, 0)', doubles(-4)],
    ['round(1.125, 2)', doubles(1.12)],
    ['round(1.375, 2.5)', doubles(1.38)],
    ['round(1e16, 2)', doubles(1e16)],
    ['sign(-2.5)', ints(-1)],
    ['sign(Missing)', ints(0)],
    ['sin(0)', doubles(0)],
    ['sin(1.5707963267948966)', doubles(1)],
    ['sqrt(4)', doubles(2)],
    ['tan(0)', doubles(0)],
    ['truncate(-2.75)', doubles(-2)],
    ['floor(Missing)', doubles(0)],
    ["sqrt('1,600')", doubles(40)],
    ["sqrt('4E2')", doubles(20)],
    ['(1.0 / 0) > 2.0', true],
    ['(0.0 / 0) < 2.0', true],
    ['sign(1.0 / 0)', ints(1)],
  ] satisfies [string, FormulaValue][])('%s', expectValue);
});

it.each([
  ['exp(1)', 2.718281828459045],
  ['tan(0.7853981633974483)', 1],
] satisfies [string, number][])(
  '%s returns a Double with the expected magnitude',
  (source, expected) => {
    const result = evaluate(source);
    if (!('value' in result) || typeof result.value !== 'object' || result.value?.kind !== 'double')
      throw new Error('Expected a Double');
    expect(result.value.value).toBeCloseTo(expected, 14);
  },
);

describe('positioned failures', () => {
  it.each([
    [' 9223372036854775808', 1, /Int64 range/],
    [' 1e500', 1, /Double range/],
    [' #2023-02-29#', 1, /Invalid invariant DateTime/],
    ['#2024-01-01T24:00#', 0, /Invalid invariant DateTime/],
    ['#Friday, January 1, 1970#', 0, /Invalid invariant DateTime/],
    ['1 + (Missing * 2)', 5, /Null operand for \*/],
    ['2 / Missing', 0, /Null operand for \//],
    ['Missing = Missing', 0, /Null operand in comparison/],
    ['2 > Missing', 0, /Null operand in comparison/],
    ['2 + true', 0, /needs numbers or text/],
    ["1 + 'a'", 0, /needs numbers or text/],
    ["1 + '2e1'", 0, /needs numbers or text/],
    ['T + U', 0, /needs numbers or text/],
    ['#1/1/70# - #1/2/70#', 0, /needs numbers or text/],
    ['D + 2.5', 0, /Cannot mix Decimal/],
    ['S * D', 0, /Cannot mix Decimal/],
    ["'79228162514264337593543950335' * 2", 0, /Decimal overflow/],
    ['L / L0', 0, /infinite or not a number/],
    ['1 / 0', 0, /infinite or not a number/],
    ['1 % 0', 0, /Division by zero/],
    ['D / 0', 0, /Division by zero/],
    ['D % 0', 0, /Division by zero/],
    ['(-2147483647 - 1) % -1', 1, /Integer division overflow/],
    ['High % -1', 0, /Integer division overflow/],
    ['1.0 / 0', 0, /infinite or not a number/],
    ['0.0 / 0', 0, /infinite or not a number/],
    ['S / Z', 0, /infinite or not a number/],
    ['2.0 % 0', 0, /infinite or not a number/],
    ['exp(1000)', 0, /infinite or not a number/],
    ['if(true, sqrt(-1), 0)', 9, /infinite or not a number/],
    ["2.0 = 'a'", 0, /Cannot compare/],
    ['T = #1/1/70#', 0, /Cannot compare/],
    ["T = 'a'", 0, /Cannot compare/],
    ["L = '7.5'", 0, /Cannot compare/],
    ['9223372036854775807 = 1e20', 0, /Cannot compare/],
    ['true and unknown()', 9, /Unknown function/],
    ['false or unknown()', 9, /Unknown function/],
    ["'x' and unknown()", 0, /left side of “and”/],
    ["true and 'x'", 0, /right side of “and”/],
    ["!'x'", 0, /cannot be converted to true or false/],
    ["'x' ? 1 : 2", 0, /cannot be converted to true or false/],
    ["if('x', 1, 2)", 0, /cannot be converted to true or false/],
    ['65536 & unknown()', 0, /Left operand.*UInt16/],
    ['4 << -1', 0, /Right operand.*UInt16/],
    ["~'2.5'", 0, /Operand.*UInt16/],
    ['max(0, 1e20)', 0, /cannot be converted to int32/],
    ['max(true, 2)', 0, /First argument must be a number/],
    ["min(1, 'x')", 0, /cannot be converted to Decimal/],
    ['abs(1e30)', 0, /cannot be converted to Decimal/],
    ['abs(T)', 0, /cannot be converted to Decimal/],
    ['floor(T)', 0, /cannot be converted to Double/],
    ['pow(T, unknown())', 0, /First argument cannot be converted to Double/],
    ['pow(2, T)', 0, /Second argument cannot be converted to Double/],
    ['round(2.5, 32768)', 0, /Int16/],
    ['round(2.5, 16)', 0, /between 0 and 15/],
    ['round(2.5, -1)', 0, /between 0 and 15/],
    ['in(Missing, 1)', 0, /Null operand in comparison/],
    ['log(8, 1)', 0, /infinite or not a number/],
    ['sign(sqrt(-1))', 0, /other than NaN/],
    ['abs(4 + (2 % 0))', 9, /Division by zero/],
    ['1 + unknown()', 4, /Unknown function: unknown/],
    ['left(x, 4)', 0, /takes 3 arguments?, not 2\./],
    ['left(unknown(), 0, 1)', 5, /^Unknown function: unknown\./],
    ['log(8)', 0, /takes 2 arguments?, not 1\./],
    ['round(2.5)', 0, /takes 2 arguments?, not 1\./],
    ['format(1)', 0, /takes 2 or 3 arguments?, not 1\./],
    ['isnull()', 0, /takes 1 or 2 arguments?, not 0\./],
    ['DriverSectorTime(1, 2, true)', 0, /^Unknown driver field: driversectortime\./],
    ['DriverSectorTime(1)', 0, /takes 3 arguments?, not 1\./],
    ['DriverGameSpecificData(1)', 0, /takes 2 arguments?, not 1\./],
    ['getbestlapopponentleaderboardposition()', 0, /takes 1 arguments?, not 0\./],
  ] as const)('%s', (source, position, reason) => {
    const result = evaluate(source);
    if (!('error' in result)) throw new Error('Expected an evaluation failure');
    expect(result.error.position).toBe(position);
    expect(result.error.reason).toMatch(reason);
  });
});

it('only looks up arguments and operands asked for by the active path', () => {
  const lookedUp: string[] = [];
  const lookup = (name: string) => {
    lookedUp.push(name);
    return inputs.lookup(name);
  };
  expect(
    evaluate('if([Rpms] > 0 and true, in(7, L, [Never]), [Never])', { ...inputs, lookup }),
  ).toEqual({
    value: true,
  });
  expect(lookedUp).toEqual(['DataCorePlugin.GameData.Rpms', 'DataCorePlugin.GameData.L']);
});

it.each([
  { kind: 'int32', value: 0.5 },
  longs(9223372036854775808n),
  decimals(1n, -1),
  decimals(1n << 96n),
  dates(-1n),
  spans(-(1n << 63n) - 1n),
] satisfies FormulaValue[])(
  'rejects invalid input shapes before computing with them (%o)',
  (value) => {
    const result = evaluate("'prefix' + [Input]", { ...inputs, lookup: () => value });
    if (!('error' in result)) throw new Error('Expected an evaluation failure');
    expect(result.error.position).toBe(11);
    expect(result.error.reason).toMatch(/outside the range/);
  },
);

it('evaluates a deep expression without using the JS call stack', () => {
  expectValue('1 + '.repeat(20000) + '1', ints(20001));
});
