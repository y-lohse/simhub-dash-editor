import { conversionText } from '../formula/conversions';
import type { FormulaValue } from '../formula/values';
import type { ScreenVariables } from '../live/compute-screen';
import type { VariableProblem } from '../live/dashboard-variables';
import { formatDateTime, formatDuration } from './temporal-text';

/** Said under a widget variable's value while it is not its own formula's. */
export const PASSED_NOTE = 'The dashboard passes this value, so the formula is not used.';

/** A value as text: numbers as formulas write them, text quoted, temporal values as the fields. */
export function formatVariableValue(value: FormulaValue): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'string') return JSON.stringify(value);
  switch (value.kind) {
    case 'timespan':
      return formatDuration(value.ticks);
    case 'date':
      return formatDateTime(value.ticks);
    default:
      return conversionText(value);
  }
}

/**
 * The problems of the shown file's own variables, the layer screens' included; those of the widget
 * instances on the screen are left out.
 */
export function shownFileProblems(
  variables: ScreenVariables,
  layers: readonly Pick<ScreenVariables, 'problems'>[],
): VariableProblem[] {
  return [variables, ...layers].flatMap(({ problems }) =>
    problems.filter((problem) => problem.widget === undefined),
  );
}

/**
 * Why the variable `name` of the file `fileName` fails. Problems go by name, so variables of one
 * name share them.
 */
export function variableReasons(
  problems: readonly VariableProblem[],
  fileName: string,
  name: string,
): string[] {
  const lower = name.toLowerCase();
  return problems
    .filter((problem) => problem.file === fileName && problem.variable.toLowerCase() === lower)
    .map((problem) => problem.reason);
}

export function sameProblems(
  a: readonly VariableProblem[],
  b: readonly VariableProblem[],
): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
