// How a formula's result becomes a property value: docs/format/simhub-item-model.md, "Bindings".
import { sampleColorRamp } from '../formula/color-ramp';
import { readColorText, type ArgbColor } from '../formula/color-text';
import { conversionText, toBoolean, toDouble, toInteger } from '../formula/conversions';
import { defaultValueText, formatValue } from '../formula/format-value';
import type { FormulaValue } from '../formula/values';
import { formatColor } from '../model/color';
import type { ColorGradientBindingProps, JsonObject } from '../model/dashboard';
import type { PropertyType } from './bindable-properties';

/** A computed property value, as the model holds it (colours as `#AARRGGBB` text). */
export type LiveValue = string | number | boolean | JsonObject;

export type Conversion = { value: LiveValue } | { reason: string };

const INT32_MIN = -2147483648n;
const INT32_MAX = 2147483647n;

/** How the problem list words a `FormatString` that could not be applied. */
export function formatFailure(formatString: string, reason: string): string {
  return `FormatString "${formatString}": ${reason}`;
}

export function convertResult(
  value: FormulaValue,
  type: PropertyType,
  formatString: string | undefined,
): Conversion {
  if (type === 'string') {
    if (formatString === undefined || formatString === '')
      return { value: defaultValueText(value) };
    const text = formatValue(value, formatString);
    return typeof text === 'string'
      ? { value: text }
      : { reason: formatFailure(formatString, text.reason) };
  }
  if (value === null) return { reason: `the result is null, which is not a ${type}` };
  switch (type) {
    case 'Color':
    case 'Brush': {
      const color = readColorText(conversionText(value));
      if (color === null) return { reason: `"${conversionText(value)}" is not a colour` };
      const text = formatColor(color);
      return { value: type === 'Color' ? text : { SolidColorBrush: { '@Color': text } } };
    }
    case 'double': {
      const number = toDouble(value);
      if (number === undefined) return { reason: `${describe(value)} is not a number` };
      return Number.isFinite(number)
        ? { value: number }
        : { reason: 'the result is infinite or not a number' };
    }
    case 'int': {
      const integer = toInteger(value, INT32_MIN, INT32_MAX);
      return integer === undefined
        ? { reason: `${describe(value)} is not a whole number in the Int32 range` }
        : { value: Number(integer) };
    }
    case 'bool': {
      const flag = toBoolean(value);
      return flag === undefined
        ? { reason: `${describe(value)} is not true or false` }
        : { value: flag };
    }
  }
}

/** Mode 4: the result, as a number, sampled on the binding's colour scale. */
export function sampleGradient(
  value: FormulaValue,
  binding: ColorGradientBindingProps,
): Conversion {
  const number = value === null ? undefined : toDouble(value);
  if (number === undefined || !Number.isFinite(number)) {
    return { reason: `${describe(value)} is not a finite number for the colour scale` };
  }
  const start = stop(binding.StartColor, binding.StartColorValue, 'start');
  if (typeof start === 'string') return { reason: start };
  const end = stop(binding.EndColor, binding.EndColorValue, 'end');
  if (typeof end === 'string') return { reason: end };
  let middle = null;
  if (binding.EnableMiddleColor === true) {
    middle = stop(binding.MiddleColor, binding.MiddleColorValue, 'middle');
    if (typeof middle === 'string') return { reason: middle };
  }
  const color =
    middle === null
      ? sampleColorRamp(number, [start, end])
      : sampleColorRamp(number, [start, middle, end]);
  return color === null
    ? { reason: 'the middle value of the colour scale is not between its start and end values' }
    : { value: formatColor(color) };
}

function stop(
  text: string | undefined,
  value: number | undefined,
  name: 'start' | 'middle' | 'end',
): { value: number; color: ArgbColor } | string {
  if (text === undefined) return `the colour scale has no ${name} colour`;
  const color = readColorText(text);
  if (color === null) return `the colour scale's ${name} colour "${text}" is not a colour`;
  if (value === undefined || !Number.isFinite(value)) {
    return `the colour scale has no ${name} value`;
  }
  return { value, color };
}

function describe(value: FormulaValue): string {
  if (value === null) return 'null';
  return typeof value === 'string' ? `"${value}"` : conversionText(value);
}
