import { conversionText } from './conversions';
import { formatNumber } from './display-number';
import { formatDateTime, formatDuration } from './display-temporal';
import { isNumeric, isProblem, type FormulaValue, type ValueProblem } from './values';

export function defaultValueText(value: FormulaValue): string {
  if (isNumeric(value) && (value.kind === 'double' || value.kind === 'single')) {
    const text = formatNumber(value, '');
    if (!isProblem(text)) return text;
  }
  return conversionText(value);
}

export function formatValue(value: FormulaValue, pattern: string): string | ValueProblem {
  if (isNumeric(value)) return formatNumber(value, pattern);
  if (typeof value === 'object' && value !== null) {
    return value.kind === 'date'
      ? formatDateTime(value.ticks, pattern)
      : formatDuration(value.ticks, pattern);
  }
  return defaultValueText(value);
}
