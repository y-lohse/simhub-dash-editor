import { conversionText } from '../formula/conversions';
import type { FormulaValue } from '../formula/values';
import type { LiveLayers } from '../live/compute-frame';
import type { ScreenVariables } from '../live/compute-screen';
import { formatDateTime, formatDuration } from './temporal-text';

/** A variable as the panel shows it. */
export interface ShownVariable {
  readonly name: string;
  readonly value: string;
  readonly problems: readonly string[];
}

/** The variables of one file: the shown screen's file, or a widget instance. */
export interface VariableGroup {
  readonly key: string;
  /** The file name, or the widget instance's label. */
  readonly title: string;
  readonly variables: readonly ShownVariable[];
}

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

function group(
  key: string,
  title: string,
  values: ReadonlyMap<string, FormulaValue>,
  problems: readonly { variable: string; reason: string }[],
): VariableGroup {
  return {
    key,
    title,
    variables: [...values].map(([name, value]) => ({
      name,
      value: formatVariableValue(value),
      problems: problems
        .filter((problem) => problem.variable.toLowerCase() === name.toLowerCase())
        .map((problem) => problem.reason),
    })),
  };
}

/**
 * The shown file's variables (`fileName`), then each shown widget instance's, each variable with
 * its problems; groups without variables are left out.
 */
export function variableGroups(fileName: string, variables: ScreenVariables): VariableGroup[] {
  const { values, problems, widgets } = variables;
  return [
    group(
      '',
      fileName,
      values,
      problems.filter((problem) => problem.widget === undefined),
    ),
    ...[...widgets].map(([path, instance]) =>
      group(
        path,
        instance.label,
        instance.values,
        problems.filter((problem) => problem.widget === instance.label),
      ),
    ),
  ].filter((variableGroup) => variableGroup.variables.length > 0);
}

/**
 * `variables` with the widget instances the layer screens show, their paths after the layer
 * screen's index and `:` (paths only name an item within one screen).
 */
export function withLayerVariables(
  variables: ScreenVariables,
  layers: LiveLayers,
): ScreenVariables {
  const shown = [...layers.below, ...layers.above];
  if (shown.length === 0) return variables;
  return {
    values: variables.values,
    problems: [...variables.problems, ...shown.flatMap((layer) => layer.variables.problems)],
    widgets: new Map([
      ...variables.widgets,
      ...shown.flatMap((layer) =>
        [...layer.variables.widgets].map(
          ([path, instance]) => [`${String(layer.screenIndex)}:${path}`, instance] as const,
        ),
      ),
    ]),
  };
}

export function sameVariableGroups(
  a: readonly VariableGroup[],
  b: readonly VariableGroup[],
): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
