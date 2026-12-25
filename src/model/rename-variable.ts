// Renaming a dashboard variable in everything that names it:
// docs/decisions/0017-renaming-variables.md.
import { renameVariableReads } from '../formula/variable-reads';
import {
  RENAMED_FROM,
  type Dashboard,
  type DashboardFile,
  type DashboardPackage,
  type DashboardVariable,
  type Formula,
} from './dashboard';
import { updateFile } from './edit-dashboard';
import { beforeRenames, indexOfVariable } from './variable-identity';

/** A formula a rename left alone although it may use the variable. */
export interface FormulaLeft {
  /** e.g. `Dash.djson › Main › “gear” › Text`. */
  readonly place: string;
  readonly reason: 'JavaScript' | 'syntax error' | 'builds the name';
}

export interface Renamed {
  readonly dashboardPackage: DashboardPackage;
  readonly left: readonly FormulaLeft[];
  /** The widget items that now pass two values under the new name. */
  readonly passedTwice: readonly string[];
}

/**
 * The package with the variable `identity` of the file `fileName` called `name`, which the caller
 * has checked (`variableNameProblem`).
 */
export function renameVariable(
  dashboardPackage: DashboardPackage,
  fileName: string,
  identity: string,
  name: string,
): Renamed {
  const left: FormulaLeft[] = [];
  const passedTwice: string[] = [];
  const { main, widgets } = dashboardPackage;
  const file = [main, ...widgets].find((one) => one.fileName === fileName);
  const variables = file?.dashboard.Variables?.DashboardVariables ?? [];
  const index = indexOfVariable(variables, identity);
  const old = variables[index]?.VariableName ?? '';
  if (index < 0 || old === name) return { dashboardPackage, left, passedTwice };
  // A read takes the first of a name, so the others of that name are read by nothing.
  const first = variables.findIndex((one) => sameName(one.VariableName, old)) === index;

  let renamed = dashboardPackage;
  if (first) {
    renamed = updateFile(renamed, fileName, (current) =>
      withDashboard(current, (dashboard, place) => {
        if (!isFormula(dashboard)) return dashboard;
        return renamedFormula(dashboard, old, name, (reason) => {
          left.push({ place: place.join(' › '), reason });
        });
      }),
    );
    if (main.fileName !== fileName) {
      for (const each of [main, ...widgets]) {
        renamed = updateFile(renamed, each.fileName, (current) =>
          withDashboard(current, (object, place) =>
            renamedPasses(object, fileName, old, name, () => {
              passedTwice.push(place.join(' › '));
            }),
          ),
        );
      }
    }
  }
  renamed = updateFile(renamed, fileName, (current) => {
    const { Variables } = current.dashboard;
    const list = Variables?.DashboardVariables ?? [];
    const variable = list[index];
    if (variable === undefined) return current;
    const DashboardVariables = list.with(index, { ...variable, VariableName: name });
    return {
      ...current,
      dashboard: { ...current.dashboard, Variables: { ...Variables, DashboardVariables } },
    };
  });
  return { dashboardPackage: renamed, left, passedTwice };
}

/** Whether a formula of the file reads the variable, or is one a rename would leave as it may. */
export function readsVariable(file: DashboardFile, name: string): boolean {
  let reads = false;
  withDashboard(file, (object) => {
    if (reads || !isFormula(object)) return object;
    const renamed = renamedFormula(object, name, `${name}_`, () => {
      reads = true;
    });
    if (renamed !== object) reads = true;
    return object;
  });
  return reads;
}

function sameName(a: string | undefined, b: string): boolean {
  return (a ?? '').toLowerCase() === b.toLowerCase();
}

function renamedFormula(
  formula: Formula,
  from: string,
  to: string,
  leave: (reason: FormulaLeft['reason']) => void,
): Formula {
  const expression = formula.Expression ?? '';
  if (expression.trim() === '') return formula;
  if ((formula.Interpreter ?? 0) !== 0) {
    if (mayMention(`${formula.PreExpression ?? ''}\n${expression}`, from)) leave('JavaScript');
    return formula;
  }
  const reads = renameVariableReads(expression, from, to);
  if (reads === null) {
    if (mayMention(expression, from)) leave('syntax error');
    return formula;
  }
  if (reads.mayBuildName) leave('builds the name');
  if (reads.source === expression) return formula;
  return {
    ...formula,
    Expression: reads.source,
    [RENAMED_FROM]: { formula: beforeRenames(formula) ?? formula, expression: reads.source },
  };
}

/** Whether a text that cannot be read as NCalc may use the variable: by name, or by building one. */
function mayMention(text: string, name: string): boolean {
  return (
    text.toLowerCase().includes(`variable.${name.toLowerCase()}`) ||
    /variable\.(['"`]|\$\{)/i.test(text)
  );
}

/** `object` with the values it passes to `target` renamed, when it is a widget item that does. */
function renamedPasses(
  object: Record<string, unknown>,
  target: string,
  from: string,
  to: string,
  twice: () => void,
): Record<string, unknown> {
  const { FileName, Variables } = object;
  if (typeof FileName !== 'string' || !sameName(FileName, target) || !isObject(Variables)) {
    return object;
  }
  const list = Variables['DashboardVariables'];
  if (!Array.isArray(list)) return object;
  const passed: unknown[] = list;
  const named = (entry: unknown, name: string): entry is DashboardVariable =>
    isObject(entry) &&
    typeof entry['VariableName'] === 'string' &&
    sameName(entry['VariableName'], name);
  if (!passed.some((entry) => named(entry, from))) return object;
  if (!sameName(from, to) && passed.some((entry) => named(entry, to))) twice();
  const DashboardVariables = passed.map((entry) =>
    named(entry, from) ? { ...entry, VariableName: to } : entry,
  );
  return { ...object, Variables: { ...Variables, DashboardVariables } };
}

type Change = (
  object: Record<string, unknown>,
  place: readonly string[],
) => Record<string, unknown> | Formula;

/**
 * The file with every object of its dashboard, unsupported items' JSON included, replaced by what
 * `change` makes of it; the file itself when nothing changes.
 */
export function withDashboard<File extends { fileName: string; dashboard: Dashboard }>(
  file: File,
  change: Change,
): File {
  const dashboard = mapObjects(file.dashboard, [file.fileName], '', change);
  return dashboard === file.dashboard || !isDashboard(dashboard) ? file : { ...file, dashboard };
}

/** A dashboard stays one: `change` keeps every object's shape. */
function isDashboard(value: unknown): value is Dashboard {
  return isObject(value);
}

/** An object with a text `Expression` is a formula wherever a dashboard holds one. */
export function isFormula(
  object: Record<string, unknown>,
): object is Record<string, unknown> & Formula {
  return typeof object['Expression'] === 'string';
}

/** `key` is the one `value` sits under; `place` names where it is, for messages. */
function mapObjects(
  value: unknown,
  place: readonly string[],
  key: string,
  change: Change,
): unknown {
  if (Array.isArray(value)) {
    const list: unknown[] = value;
    const mapped = list.map((element, index) => {
      const label = elementLabel(key, element, index, place.length === 1);
      return mapObjects(element, label === null ? place : [...place, label], '', change);
    });
    return mapped.every((element, i) => element === list[i]) ? list : mapped;
  }
  if (!isObject(value)) return value;
  let copy = value;
  for (const [childKey, child] of Object.entries(value)) {
    let childPlace = place;
    if (childKey === 'ScreenEnabledExpression' || childKey === 'OverlayTriggerExpression') {
      childPlace = [...place, childKey];
    }
    const mapped =
      childKey === 'Bindings' && isObject(child)
        ? mapBindings(child, place, key, change)
        : mapObjects(child, childPlace, childKey, change);
    // A spread keeps the key order and the symbol keys.
    if (mapped !== child) copy = { ...copy, [childKey]: mapped };
  }
  return change(copy, place);
}

function mapBindings(
  bindings: Record<string, unknown>,
  place: readonly string[],
  owner: string,
  change: Change,
): Record<string, unknown> {
  // `props` is where the model keeps an item's own keys; other owners are its sub-objects.
  const prefix = owner === 'props' || owner === '' ? '' : `${owner}.`;
  let copy = bindings;
  for (const [property, binding] of Object.entries(bindings)) {
    const mapped = mapObjects(binding, [...place, `${prefix}${property}`], '', change);
    if (mapped !== binding) copy = { ...copy, [property]: mapped };
  }
  return copy;
}

function elementLabel(
  key: string,
  element: unknown,
  index: number,
  atRoot: boolean,
): string | null {
  if (!isObject(element)) return null;
  // The model wraps an item as `{ kind, props }`; an unsupported item's children are raw JSON.
  const props = isObject(element['props']) ? element['props'] : element;
  const name = props[key === 'DashboardVariables' ? 'VariableName' : 'Name'];
  const written = typeof name === 'string' && name !== '' ? name : null;
  switch (key) {
    case 'Screens':
      return written ?? `Screen ${String(index + 1)}`;
    case 'Items':
    case 'Childrens':
      return written === null ? `unnamed item ${String(index + 1)}` : `“${written}”`;
    case 'DashboardVariables':
      return atRoot
        ? `variable “${written ?? String(index + 1)}”`
        : `Variables.${written ?? String(index + 1)}`;
    default:
      return null;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Uint8Array)
  );
}
