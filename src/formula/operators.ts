import { conversionText, toBoolean, toDecimal, toDouble, toInteger, toSingle } from './conversions';
import { alignDecimals, divideDecimal, fitDecimal, parseDecimal } from './decimal';
import type { BinaryOperator } from './syntax';
import {
  double,
  int32,
  int64,
  isNumeric,
  problem,
  single,
  type ComputedValue,
  type FormulaValue,
  type NumericValue,
} from './values';

type Arithmetic = '+' | '-' | '*' | '/' | '%';
type Comparison = '=' | '!=' | '<' | '<=' | '>' | '>=';
type Bitwise = '&' | '|' | '^' | '<<' | '>>';

function numericOperand(value: FormulaValue): NumericValue | undefined {
  return typeof value === 'string' ? parseDecimal(value) : isNumeric(value) ? value : undefined;
}

function integerMath(op: Arithmetic, a: bigint, b: bigint): bigint {
  switch (op) {
    case '+':
      return a + b;
    case '-':
      return a - b;
    case '*':
      return a * b;
    case '/':
      return a / b;
    case '%':
      return a % b;
  }
}

function floatingMath(op: Arithmetic, a: number, b: number): number {
  switch (op) {
    case '+':
      return a + b;
    case '-':
      return a - b;
    case '*':
      return a * b;
    case '/':
      return a / b;
    case '%':
      return a % b;
  }
}

export function arithmetic(op: Arithmetic, left: FormulaValue, right: FormulaValue): ComputedValue {
  if (op === '+' && typeof left === 'string') return left + conversionText(right);
  if (left === null || right === null)
    return problem(`Null operand for ${op}: a value is empty. Give it a default with isnull().`);
  const a = numericOperand(left);
  const b = numericOperand(right);
  if (!a || !b)
    return problem(
      `“${op}” needs numbers or text that reads as a number. Replace the other value.`,
    );
  if (a.kind === 'decimal' || b.kind === 'decimal') {
    if (a.kind === 'single' || b.kind === 'single' || a.kind === 'double' || b.kind === 'double') {
      return problem(`Cannot mix Decimal with floating-point operands for ${op}`);
    }
    const x = toDecimal(a);
    const y = toDecimal(b);
    if (!x || !y) throw new Error('Decimal promotion requires integers or decimals');
    if ((op === '/' || op === '%') && y.coefficient === 0n)
      return problem('Division by zero. Test the divisor first with if().');
    if (op === '/') return divideDecimal(x, y) ?? problem('Decimal overflow');
    if (op === '*')
      return (
        fitDecimal(x.coefficient * y.coefficient, x.scale + y.scale) ?? problem('Decimal overflow')
      );
    const aligned = alignDecimals(x, y);
    return (
      fitDecimal(integerMath(op, aligned.x, aligned.y), aligned.scale) ??
      problem('Decimal overflow')
    );
  }
  if (a.kind === 'double' || b.kind === 'double')
    return double(floatingMath(op, Number(a.value), Number(b.value)));
  if (a.kind === 'single' || b.kind === 'single')
    return single(floatingMath(op, toSingle(a), toSingle(b)));
  if (op === '/') return double(Number(a.value) / Number(b.value));
  const x = BigInt(a.value);
  const y = BigInt(b.value);
  const wide = a.kind === 'int64' || b.kind === 'int64';
  if (op === '%' && y === 0n) return problem('Division by zero. Test the divisor first with if().');
  if (op === '%' && y === -1n && x === (wide ? -9223372036854775808n : -2147483648n)) {
    return problem('Integer division overflow');
  }
  const value = integerMath(op, x, y);
  return wide ? int64(value) : int32(Number(BigInt.asIntN(32, value)));
}

const collator = new Intl.Collator('en-US');
type NonNull = Exclude<FormulaValue, null>;
type Kind = Exclude<NonNull, boolean | string>['kind'] | 'boolean' | 'string';
const precedence: readonly Kind[] = ['int64', 'double', 'boolean', 'string', 'decimal'];

function kind(value: NonNull): Kind {
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'string') return 'string';
  return value.kind;
}

function signOfOrder(a: number | bigint, b: number | bigint): number {
  if (Number.isNaN(a)) return Number.isNaN(b) ? 0 : -1;
  if (Number.isNaN(b)) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function order(a: NonNull, b: NonNull, target: Kind): number | undefined {
  switch (target) {
    case 'int32':
    case 'int64': {
      const min = target === 'int32' ? -2147483648n : -9223372036854775808n;
      const max = -min - 1n;
      const x = toInteger(a, min, max);
      const y = toInteger(b, min, max);
      if (x !== undefined && y !== undefined) return signOfOrder(x, y);
      break;
    }
    case 'single':
    case 'double': {
      const convert = target === 'single' ? toSingle : toDouble;
      const x = convert(a);
      const y = convert(b);
      if (x !== undefined && y !== undefined) return signOfOrder(x, y);
      break;
    }
    case 'decimal': {
      const x = toDecimal(a);
      const y = toDecimal(b);
      if (x && y) {
        const aligned = alignDecimals(x, y);
        return signOfOrder(aligned.x, aligned.y);
      }
      break;
    }
    case 'boolean': {
      const x = toBoolean(a);
      const y = toBoolean(b);
      if (x !== undefined && y !== undefined) return Number(x) - Number(y);
      break;
    }
    case 'string':
      if (kind(a) !== 'timespan' && kind(b) !== 'timespan')
        return collator.compare(conversionText(a), conversionText(b));
      break;
    case 'timespan':
    case 'date':
      if (typeof a === 'object' && a.kind === target && typeof b === 'object' && b.kind === target)
        return signOfOrder(a.ticks, b.ticks);
      break;
  }
}

export function comparison(op: Comparison, a: FormulaValue, b: FormulaValue): ComputedValue {
  if (a === null || b === null)
    return problem(
      'Null operand in comparison: a value is empty. Give it a default with isnull().',
    );
  const left = kind(a);
  const right = kind(b);
  const target = precedence.find((type) => type === left || type === right) ?? left;
  const result = order(a, b, target);
  if (result === undefined)
    return problem(`Cannot compare ${left} and ${right} as ${target}. Compare values of one kind.`);
  switch (op) {
    case '=':
      return result === 0;
    case '!=':
      return result !== 0;
    case '<':
      return result < 0;
    case '<=':
      return result <= 0;
    case '>':
      return result > 0;
    case '>=':
      return result >= 0;
  }
}

export function bitOperand(value: FormulaValue): number | undefined {
  const integer = toInteger(value, 0n, 65535n);
  return integer === undefined ? undefined : Number(integer);
}

export function bitwise(op: Bitwise, a: number, b: number): NumericValue {
  switch (op) {
    case '&':
      return int32(a & b);
    case '|':
      return int32(a | b);
    case '^':
      return int32(a ^ b);
    case '<<':
      return int32(a << b);
    case '>>':
      return int32(a >> b);
  }
}

export function isBitwise(op: BinaryOperator): op is Bitwise {
  return op === '&' || op === '|' || op === '^' || op === '<<' || op === '>>';
}
