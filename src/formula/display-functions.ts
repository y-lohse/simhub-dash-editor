import { toBoolean, toDouble, toInteger } from './conversions';
import { durationParts, ticksPerSecond } from './display-temporal';
import { defaultValueText, formatValue } from './format-value';
import type { FormulaFunction } from './function-table';
import { double, int32, isNumeric, problem, type FormulaValue } from './values';

const intArgument = (value: FormulaValue) => toInteger(value, -2147483648n, 2147483647n);

export const format: FormulaFunction = function* ({ arg, args }) {
  const value = yield* arg(0);
  const pattern = defaultValueText(yield* arg(1));
  const addSign = args.length === 3 ? toBoolean(yield* arg(2)) : false;
  if (addSign === undefined) return problem('Sign flag cannot be converted to Boolean');
  if (value === null) return null;
  const text = formatValue(value, pattern);
  if (typeof text !== 'string' || !addSign || !isNumeric(value)) return text;
  if (value.kind === 'single') return text;
  if (
    value.kind === 'decimal'
      ? value.coefficient >= 0n
      : value.value >= 0 && Number.isFinite(Number(value.value))
  )
    return `+${text}`;
  return text;
};

export const isNull: FormulaFunction = function* ({ arg, args }) {
  const value = yield* arg(0);
  if (args.length === 1) return value === null;
  return value === null ? yield* arg(1) : value;
};

function caseText(text: string, upper: boolean): string {
  return Array.from(text, (letter) => {
    const changed = upper ? letter.toUpperCase() : letter.toLowerCase();
    return changed.length === letter.length ? changed : letter;
  }).join('');
}

const titleLetters = new Map(
  Array.from('ǄǅǆǇǈǉǊǋǌǱǲǳ', (letter, index) => [letter, 'ǅǈǋǲ'.charAt(Math.floor(index / 3))]),
);

function titleCase(text: string): string {
  return text.replace(/\p{L}(?:[^\p{Z}\p{C}\p{P}\p{S}]|')*/gu, (word) => {
    const first = Array.from(word)[0] ?? '';
    const rest = word.slice(first.length);
    const tail = /\p{Ll}/u.test(word)
      ? caseText(rest, false)
      : rest.replace(/'.*/su, (part) => caseText(part, false));
    return (titleLetters.get(first) ?? caseText(first, true)) + tail;
  });
}

export const lowerCase: FormulaFunction = function* ({ arg }) {
  return caseText(defaultValueText(yield* arg(0)), false);
};

export const upperCase: FormulaFunction = function* ({ arg }) {
  return caseText(defaultValueText(yield* arg(0)), true);
};

export const title: FormulaFunction = function* ({ arg }) {
  return titleCase(defaultValueText(yield* arg(0)));
};

export function substring(fromRight: boolean): FormulaFunction {
  return function* ({ arg }) {
    const text = defaultValueText(yield* arg(0));
    const start = intArgument(yield* arg(1));
    const length = intArgument(yield* arg(2));
    if (start === undefined || length === undefined)
      return problem('Substring start and length must be Int32');
    const offset = Math.max(0, Math.min(Number(start), text.length));
    const count = Math.max(0, Number(length));
    if (!fromRight) return text.slice(offset, offset + count);
    const end = text.length - offset;
    return text.slice(Math.max(0, end - count), end);
  };
}

export const padLeft: FormulaFunction = function* ({ arg }) {
  const text = defaultValueText(yield* arg(0));
  const width = intArgument(yield* arg(1));
  if (width === undefined || width < 0n || (width > BigInt(text.length) && width > 1_000_000n))
    return problem('Padding width outside supported range');
  return text.padStart(Number(width), ' ');
};

export const replace: FormulaFunction = function* ({ arg }) {
  const text = defaultValueText(yield* arg(0));
  const search = defaultValueText(yield* arg(1));
  if (!search) return problem('Replacement search text must not be empty');
  const replacement = defaultValueText(yield* arg(2));
  return text.replaceAll(search, () => replacement);
};

export const secondsToTimespan: FormulaFunction = function* ({ arg }) {
  const value = yield* arg(0);
  if (value === null) return null;
  const seconds = toDouble(value);
  if (seconds === undefined || !Number.isFinite(seconds))
    return problem('Invalid TimeSpan seconds');
  const milliseconds = seconds * 1000;
  if (!Number.isFinite(milliseconds)) return problem('TimeSpan seconds outside range');
  const rounded = Math.trunc(milliseconds + (milliseconds < 0 ? -0.5 : 0.5));
  const ticks = BigInt(rounded) * 10_000n;
  return BigInt.asIntN(64, ticks) === ticks
    ? { kind: 'timespan', ticks }
    : problem('TimeSpan seconds outside range');
};

export const timespanToSeconds: FormulaFunction = function* ({ arg }) {
  const value = yield* arg(0);
  return typeof value === 'object' && value?.kind === 'timespan'
    ? double(Number(value.ticks) / Number(ticksPerSecond))
    : null;
};

export const toShortTime: FormulaFunction = function* ({ arg, args }) {
  const value = yield* arg(0);
  if (value === null) return null;
  if (typeof value !== 'object' || value.kind !== 'timespan')
    return problem('Short time requires a TimeSpan');
  const decimals = intArgument(yield* arg(1));
  if (decimals === undefined) return problem('Time decimals must be Int32');
  const alwaysSign = args.length >= 3 ? toBoolean(yield* arg(2)) : false;
  const forceMinutes = args.length >= 4 ? toBoolean(yield* arg(3)) : false;
  if (alwaysSign === undefined || forceMinutes === undefined)
    return problem('Time flags must be Boolean');
  const parts = durationParts(value.ticks);
  const places = Math.max(0, Math.min(7, Number(decimals)));
  const fraction = places ? `.${parts.fraction.slice(0, places)}` : '';
  const sign = parts.sign || (alwaysSign ? '+' : '');
  const seconds = String(parts.seconds);
  if (parts.totalHours)
    return `${sign}${String(parts.totalHours)}:${String(parts.minutes).padStart(2, '0')}:${seconds.padStart(2, '0')}${fraction}`;
  if (forceMinutes || parts.minutes)
    return `${sign}${String(parts.minutes)}:${seconds.padStart(2, '0')}${fraction}`;
  return sign + seconds + fraction;
};

export const progress: FormulaFunction = function* ({ arg, args }) {
  const start = toDouble(yield* arg(0));
  const end = toDouble(yield* arg(1));
  const current = toDouble(yield* arg(2));
  if (
    start === undefined ||
    end === undefined ||
    current === undefined ||
    ![start, end, current].every(Number.isFinite)
  )
    return problem('Progress requires finite numbers');
  if (start === end) return problem('Progress endpoints must differ');
  const divisor = Number.isFinite(end - start) ? 1 : 2;
  const relative = (current / divisor - start / divisor) / (end / divisor - start / divisor);
  const ratio = Math.max(0, Math.min(1, relative));
  if (args.length === 3) return double(100 * ratio);
  const steps = intArgument(yield* arg(3));
  if (steps === undefined || steps <= 0n) return problem('Progress steps must be a positive Int32');
  return double(100 * (Math.floor(ratio * Number(steps)) / Number(steps)));
};

function versionParts(text: string): bigint[] | undefined {
  const parts = text.split('.');
  if (parts.length < 2 || parts.length > 4) return undefined;
  const result = [];
  for (const part of parts) {
    const number = intArgument(part);
    if (number === undefined || number < 0n) return undefined;
    result.push(number);
  }
  return result;
}

export const compareVersions: FormulaFunction = function* ({ arg }) {
  const left = versionParts(defaultValueText(yield* arg(0)));
  const right = versionParts(defaultValueText(yield* arg(1)));
  if (!left || !right)
    return problem('Versions must have two to four nonnegative Int32 components');
  for (let i = 0; i < 4; i++) {
    const a = left[i] ?? -1n;
    const b = right[i] ?? -1n;
    if (a !== b) return int32(a < b ? -1 : 1);
  }
  return int32(0);
};
