import { roundToEven, toBoolean, toDecimal, toDouble, toInteger, toSingle } from './conversions';
import { alignDecimals, parseDecimal } from './decimal';
import type { FormulaFunction } from './function-table';
import { comparison } from './operators';
import { double, int32, int64, isNumeric, problem, single, type FormulaValue } from './values';

export function unaryDouble(math: (x: number) => number): FormulaFunction {
  return function* ({ arg }) {
    const value = toDouble(yield* arg(0));
    return value === undefined
      ? problem('Argument cannot be converted to Double. Give it a number.')
      : double(math(value));
  };
}

export function binaryDouble(math: (x: number, y: number) => number): FormulaFunction {
  return function* ({ arg }) {
    const x = toDouble(yield* arg(0));
    if (x === undefined)
      return problem('First argument cannot be converted to Double. Give it a number.');
    const y = toDouble(yield* arg(1));
    return y === undefined
      ? problem('Second argument cannot be converted to Double. Give it a number.')
      : double(math(x, y));
  };
}

export const absolute: FormulaFunction = function* ({ arg }) {
  const value = toDecimal(yield* arg(0));
  if (!value) return problem('Argument cannot be converted to Decimal. Give it a number.');
  return value.coefficient < 0n ? { ...value, coefficient: -value.coefficient } : value;
};

export const conditional: FormulaFunction = function* ({ arg }) {
  const condition = toBoolean(yield* arg(0));
  if (condition === undefined)
    return problem('The condition cannot be converted to true or false. Compare it, as in x > 0.');
  return yield* arg(condition ? 1 : 2);
};

export const membership: FormulaFunction = function* ({ arg, args }) {
  const value = yield* arg(0);
  for (let i = 1; i < args.length; i++) {
    const equal = comparison('=', value, yield* arg(i));
    if (equal !== false) return equal;
  }
  return false;
};

export const rounding: FormulaFunction = function* ({ arg }) {
  const value = toDouble(yield* arg(0));
  if (value === undefined)
    return problem('First argument cannot be converted to Double. Give it a number.');
  const digits = toInteger(yield* arg(1), -32768n, 32767n);
  if (digits === undefined) return problem('Rounding digits cannot be converted to Int16');
  if (digits < 0n || digits > 15n) return problem('Rounding digits must be between 0 and 15');
  if (Math.abs(value) >= 1e16) return double(value);
  const factor = 10 ** Number(digits);
  return double(roundToEven(value * factor) / factor);
};

export const sign: FormulaFunction = function* ({ arg }) {
  const value = toDouble(yield* arg(0));
  if (value === undefined || Number.isNaN(value))
    return problem('Sign requires a Double other than NaN');
  return int32(Math.sign(value));
};

function decimalIfString(value: FormulaValue) {
  return typeof value === 'string' ? parseDecimal(value) : value;
}

export function extreme(maximum: boolean): FormulaFunction {
  return function* ({ arg }) {
    const [left, right] = [yield* arg(0), yield* arg(1)];
    const a = decimalIfString(left);
    const b = decimalIfString(right);
    if (a === undefined || b === undefined)
      return problem('Argument cannot be converted to Decimal. Give it a number.');
    if (a === null) return b;
    if (b === null) return a;
    if (!isNumeric(a)) return problem('First argument must be a number');

    switch (a.kind) {
      case 'decimal': {
        const other = toDecimal(b);
        if (!other)
          return problem('Second argument cannot be converted to Decimal. Give it a number.');
        const { x, y } = alignDecimals(a, other);
        return (maximum ? x >= y : x < y) ? a : other;
      }
      case 'int32':
      case 'int64': {
        const min = a.kind === 'int32' ? -2147483648n : -9223372036854775808n;
        const other = toInteger(b, min, -min - 1n);
        if (other === undefined)
          return problem(
            `Second argument cannot be converted to ${a.kind}. Give both the same kind.`,
          );
        const x = BigInt(a.value);
        if (maximum ? x > other : x < other) return a;
        return a.kind === 'int32' ? int32(Number(other)) : int64(other);
      }
      case 'single':
      case 'double': {
        const y = a.kind === 'single' ? toSingle(b) : toDouble(b);
        if (y === undefined)
          return problem(
            `Second argument cannot be converted to ${a.kind}. Give both the same kind.`,
          );
        const x = a.value;
        const result = Number.isNaN(x) || (maximum ? x > y : x < y) ? x : y;
        return a.kind === 'single' ? single(result) : double(result);
      }
    }
  };
}

export function ieeeRemainder(x: number, y: number): number {
  const remainder = x % y;
  if (remainder === 0 || !Number.isFinite(y)) return remainder;
  const divisor = Math.abs(y);
  const distance = Math.abs(remainder);
  const complement = divisor - distance;
  const quotient = Math.abs(x / y);
  const roundsUp = roundToEven(quotient) > quotient;
  return distance > complement || (distance === complement && roundsUp)
    ? -Math.sign(x) * complement
    : remainder;
}

export function logarithm(x: number, base: number): number {
  if (base === 1 || (x !== 1 && (base === 0 || base === Infinity))) return NaN;
  return Math.log(x) / Math.log(base);
}
