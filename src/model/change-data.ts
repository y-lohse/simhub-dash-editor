import { checkFormula } from '../formula/check-formula';
import type { DashboardPackage } from './dashboard';

export type Fields = Record<string, unknown>;
export type Refusal = { error: string };
export type Edited = { dashboardPackage: DashboardPackage; warnings?: readonly string[] };

export function fields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function unexpected(data: Fields, keys: readonly string[]): Refusal | null {
  const extra = Object.keys(data).find((key) => !keys.includes(key));
  return extra === undefined
    ? null
    : { error: `Unexpected field "${extra}". Expected: ${keys.join(', ')}.` };
}

export function indexIn(value: unknown, list: readonly unknown[]): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < list.length;
}

/** The text of a formula to write, or why it cannot be. */
export function writableFormula(formula: unknown, allowErrors: boolean): string | Refusal {
  if (typeof formula !== 'string' || !formula.trim())
    return { error: 'Expected a non-empty formula string, or null to remove it.' };
  return formulaProblem(formula, allowErrors) ?? formula;
}

export function formulaProblem(source: string, allowErrors: boolean): Refusal | null {
  if (allowErrors) return null;
  const mark = checkFormula(source, []).find((mark) => mark.severity === 'error');
  return mark ? { error: `Formula error at ${String(mark.from + 1)}: ${mark.message}` } : null;
}
