// Whether a format code says anything about a value: what `formatValue` rejects or leaves unused.
import { writtenSections } from './display-number';
import { ticksPerSecond } from './display-temporal';
import { formatValue } from './format-value';
import { double, int32, isNumeric, type FormulaValue } from './values';

type Kind = 'number' | 'duration' | 'date';

const probes: readonly (readonly [Kind, FormulaValue])[] = [
  ['number', int32(1)],
  ['number', double(1.5)],
  ['duration', { kind: 'timespan', ticks: ticksPerSecond }],
  ['date', { kind: 'date', ticks: ticksPerSecond }],
];

/** A pattern the value is absent from, written with letters nobody marked as text. */
function leavesValueOut(value: FormulaValue, code: string): boolean {
  if (isNumeric(value)) {
    if (/^[a-z]\d{0,2}$/i.test(code)) return false;
    const symbols = writtenSections(code).map((section) => section.map(({ symbol }) => symbol));
    return (
      !symbols.some((section) => section.some((symbol) => symbol === '0' || symbol === '#')) &&
      symbols.some((section) => section.some((symbol) => /^[a-z]/i.test(symbol)))
    );
  }
  if (typeof value !== 'object' || value?.kind !== 'date' || code.length === 1) return false;
  const unquoted = code.replace(/\\[\s\S]|"[^"]*"|'[^']*'/g, '');
  return !/[dMyghHmstfFKz]/.test(unquoted) && /[0#a-z]/i.test(unquoted);
}

function shows(value: FormulaValue, code: string): boolean {
  return typeof formatValue(value, code) === 'string' && !leavesValueOut(value, code);
}

/** Why `code` does not write `value` as asked, in words for the user; null when it does. */
export function formatProblem(value: FormulaValue, code: string): string | null {
  if (code === '') return null;
  if (value === null) return 'Not used: the formula gives no value now.';
  if (typeof value === 'string') return 'Not used: the result is text, which is written as it is.';
  if (typeof value === 'boolean') {
    return 'Not used: the result is true or false, which is written as it is.';
  }
  if (shows(value, code)) return null;
  const kind: Kind = isNumeric(value) ? 'number' : value.kind === 'date' ? 'date' : 'duration';
  const fitting = [
    ...new Set(probes.filter(([, probe]) => shows(probe, code)).map(([name]) => name)),
  ];
  // Only a number can fit its own kind and still fail: whole numbers and the others differ.
  if (fitting.includes(kind)) {
    return value.kind === 'int32' || value.kind === 'int64'
      ? 'Only for numbers with decimals, and this is a whole number.'
      : 'Only for whole numbers, and this number has decimals.';
  }
  return fitting.length === 0
    ? `Not a valid format code for a ${kind}.`
    : `Does not fit a ${kind}: this is a ${fitting.join(' or ')} code.`;
}
