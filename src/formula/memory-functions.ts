import { argumentSource } from './argument-source';
import { conversionText, toBoolean, toDouble, toInteger } from './conversions';
import { alignDecimals } from './decimal';
import type { FormulaFunction } from './function-table';
import type { FormulaInputs } from './inputs';
import { comparison } from './operators';
import type { FormulaNode } from './syntax';
import { double, int32, problem, type FormulaValue } from './values';

function readTime({ time }: FormulaInputs, name: string) {
  if (!time?.memory || !Number.isFinite(time.nowMs) || time.nowMs < 0)
    return problem(`${name} requires formula time (nowMs) and binding memory`);
  return time;
}

function milliseconds(value: FormulaValue): number | undefined {
  const ms = toDouble(value);
  return ms !== undefined && Number.isFinite(ms) && ms >= 0 ? ms : undefined;
}

function nonNegativeInt32(value: FormulaValue): number | undefined {
  const integer = toInteger(value, 0n, 2147483647n);
  return integer === undefined ? undefined : Number(integer);
}

function callSite(args: readonly FormulaNode[]): number {
  const first = args[0];
  if (!first) throw new Error('Expected a first argument after arity validation');
  return first.position;
}

export const blink: FormulaFunction = function* ({ name, arg, inputs }) {
  const time = readTime(inputs, name);
  if ('reason' in time) return time;
  const enabled = toBoolean(yield* arg(2));
  if (enabled === undefined) return problem('Blink enabled must convert to Boolean');
  if (!enabled) return false;
  const key = conversionText(yield* arg(0));
  const delay = milliseconds(yield* arg(1));
  if (delay === undefined || delay === 0)
    return problem('Blink delay must be positive milliseconds');
  const { nowMs, memory } = time;
  const start = memory.blinkStarts.get(key) ?? nowMs;
  memory.blinkStarts.set(key, start);
  return (nowMs - start) % (2 * delay) < delay;
};

function sameSample(a: FormulaValue, b: FormulaValue): boolean {
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b;
  if (a.kind !== b.kind) return false;
  if (a.kind === 'decimal' && b.kind === 'decimal') {
    const { x, y } = alignDecimals(a, b);
    return x === y;
  }
  if ('ticks' in a && 'ticks' in b) return a.ticks === b.ticks;
  return (
    'value' in a &&
    'value' in b &&
    (a.value === b.value || (Number.isNaN(a.value) && Number.isNaN(b.value)))
  );
}

export function watchChange(trigger: 'changed' | '<' | '>'): FormulaFunction {
  return function* ({ name, arg, args, inputs }) {
    const time = readTime(inputs, name);
    if ('reason' in time) return time;
    const source = argumentSource(args[1]);
    if (source === undefined)
      return problem(`${name} requires the parsed value argument's source text`);
    const delay = milliseconds(yield* arg(0));
    if (delay === undefined) return problem('Change delay must be non-negative milliseconds');
    const value = yield* arg(1);
    const reset = args.length === 3 ? toBoolean(yield* arg(2)) : false;
    if (reset === undefined) return problem('Change reset must convert to Boolean');
    const { nowMs, memory } = time;
    const key = `${name}:${source}`;
    const previous = memory.changes.get(key);
    if (reset || !previous) {
      memory.changes.set(key, { value });
      return false;
    }
    let since = previous.since;
    if (!sameSample(previous.value, value)) {
      const matches = trigger === 'changed' || comparison(trigger, value, previous.value) === true;
      since = matches ? nowMs : undefined;
      memory.changes.set(key, { value, since });
    }
    return since !== undefined && nowMs - since < delay;
  };
}

export const loopingTimer: FormulaFunction = function* ({ name, args, arg, inputs }) {
  const time = readTime(inputs, name);
  if ('reason' in time) return time;
  const period = milliseconds(yield* arg(0));
  if (period === undefined || period === 0)
    return problem('Looping timer period must be positive milliseconds');
  const { nowMs, memory } = time;
  const key = callSite(args);
  const start = memory.timerStarts.get(key) ?? nowMs;
  memory.timerStarts.set(key, start);
  return double((nowMs - start) % period);
};

export const scroll: FormulaFunction = function* ({ name, args, arg, inputs }) {
  const time = readTime(inputs, name);
  if ('reason' in time) return time;
  const text = conversionText(yield* arg(0));
  const width = nonNegativeInt32(yield* arg(1));
  if (width === undefined) return problem('Scroll width must be a non-negative Int32');
  const delay = milliseconds(yield* arg(2));
  if (delay === undefined || delay === 0)
    return problem('Scroll delay must be positive milliseconds');
  const gap = args.length === 4 ? conversionText(yield* arg(3)) : ' ';
  const { nowMs, memory } = time;
  const key = callSite(args);
  const previous = memory.scrollStarts.get(key);
  const start = previous?.text === text ? previous.start : nowMs;
  if (previous?.text !== text) memory.scrollStarts.set(key, { text, start });
  if (width === 0) return '';
  if (text.length <= width) return text;
  const tape = text + gap;
  const offset = Math.floor(((nowMs - start) % (tape.length * delay)) / delay);
  const end = offset + width;
  return tape.slice(offset, end) + (end > tape.length ? tape.slice(0, end - tape.length) : '');
};

export const rand: FormulaFunction = function* ({ name, arg, inputs }) {
  const time = readTime(inputs, name);
  if ('reason' in time) return time;
  if (!time.random) return problem('Rand requires an injected random source');
  const max = nonNegativeInt32(yield* arg(0));
  if (max === undefined) return problem('Rand maximum must be a non-negative Int32');
  const sample = time.random();
  if (!Number.isFinite(sample) || sample < 0 || sample >= 1)
    return problem('Rand source must return a number in [0, 1)');
  return int32(Math.floor(sample * max));
};
