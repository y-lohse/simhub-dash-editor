import { dateText, durationText } from './dates';
import { decimalText, fitDecimal, floatingDecimal, parseDecimal, quotientToEven } from './decimal';
import { isNumeric, type DecimalValue, type FormulaValue, type NumericValue } from './values';

export function roundToEven(value: number): number {
  const whole = Math.trunc(value);
  const fraction = Math.abs(value - whole);
  return fraction > 0.5 || (fraction === 0.5 && whole % 2 !== 0) ? whole + Math.sign(value) : whole;
}

export function toDouble(value: FormulaValue): number | undefined {
  if (value === null || typeof value === 'boolean') return Number(value);
  if (typeof value === 'string') {
    const text = value.trim();
    if (text === 'NaN') return NaN;
    if (text === 'Infinity' || text === '-Infinity') return Number(text);
    if (!/^[+-]?(?:\d[\d,]*(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) return undefined;
    const parsed = Number(text.replaceAll(',', ''));
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  if (value.kind === 'decimal') return Number(decimalText(value));
  if ('value' in value) return Number(value.value);
}

export function toSingle(value: NumericValue): number;
export function toSingle(value: FormulaValue): number | undefined;
export function toSingle(value: FormulaValue): number | undefined {
  if (typeof value === 'object' && value?.kind === 'int64') {
    const magnitude = value.value < 0n ? -value.value : value.value;
    const shift = magnitude.toString(2).length - 24;
    if (shift > 0) {
      const unit = 1n << BigInt(shift);
      return Number(quotientToEven(value.value, unit) * unit);
    }
  }
  const converted = toDouble(value);
  return converted === undefined ? undefined : Math.fround(converted);
}

export function toDecimal(value: FormulaValue): DecimalValue | undefined {
  if (value === null || typeof value === 'boolean') return fitDecimal(BigInt(Number(value)), 0);
  if (typeof value === 'string') return parseDecimal(value);
  switch (value.kind) {
    case 'decimal':
      return value;
    case 'int32':
    case 'int64':
      return fitDecimal(BigInt(value.value), 0);
    case 'single':
      return floatingDecimal(value.value, 7);
    case 'double':
      return floatingDecimal(value.value, 15);
  }
}

export function toInteger(value: FormulaValue, min: bigint, max: bigint): bigint | undefined {
  let converted: bigint;
  if (value === null || typeof value === 'boolean') {
    converted = BigInt(Number(value));
  } else if (typeof value === 'string') {
    const text = value.trim();
    if (!/^[+-]?\d+$/.test(text)) return undefined;
    const significant = text.replace(/^([+-]?)0+(?=\d)/, '$1');
    if (significant.length > 21) return undefined;
    converted = BigInt(significant);
  } else {
    switch (value.kind) {
      case 'decimal':
        converted = quotientToEven(value.coefficient, 10n ** BigInt(value.scale));
        break;
      case 'int64':
        converted = value.value;
        break;
      case 'int32':
      case 'double':
      case 'single': {
        const rounded = roundToEven(value.value);
        if (!Number.isFinite(rounded)) return undefined;
        converted = BigInt(rounded);
        break;
      }
      default:
        return undefined;
    }
  }
  return converted >= min && converted <= max ? converted : undefined;
}

export function toBoolean(value: FormulaValue): boolean | undefined {
  if (value === null) return false;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const text = value
      .trim()
      .replace(/^\0+|\0+$/g, '')
      .trim()
      .toLowerCase();
    if (text === 'true') return true;
    if (text === 'false') return false;
  }
  if (isNumeric(value)) {
    if (value.kind === 'decimal') return value.coefficient !== 0n;
    return value.value !== 0 && value.value !== 0n;
  }
}

function generalFloat(value: number, precision: number): string {
  if (!Number.isFinite(value) || value === 0) return String(value);
  const [mantissa = '', exponent = '0'] = value.toExponential(precision - 1).split('e');
  const exp = Number(exponent);
  if (exp >= precision || exp < -4) {
    return `${mantissa.replace(/\.?0+$/, '')}E${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  }
  return Number(value.toPrecision(precision))
    .toFixed(Math.max(0, precision - exp - 1))
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '');
}

export function conversionText(value: FormulaValue): string {
  if (value === null) return '';
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  if (typeof value === 'string') return value;
  switch (value.kind) {
    case 'decimal':
      return decimalText(value);
    case 'int32':
    case 'int64':
      return value.value.toString();
    case 'double':
      return generalFloat(value.value, 15);
    case 'single':
      return generalFloat(value.value, 7);
    case 'timespan':
      return durationText(value.ticks);
    case 'date':
      return dateText(value.ticks);
  }
}
