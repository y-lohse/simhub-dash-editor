// How SimHub computes dashboard variables: docs/format/simhub-item-model.md, "Dashboard variables".
import type { FormulaMemory } from '../formula/formula-memory';
import type { FormulaValue } from '../formula/values';
import type { DashboardFile, DashboardVariable } from '../model/dashboard';
import { beforeRenames } from '../model/variable-identity';
import {
  computeFormula,
  type FormulaFailure,
  variableKey,
  type FormulaFrame,
  type FormulaResult,
  type FrameTime,
  type TestValues,
} from './live-formula';
import { variableState, type LiveState, type VariableState } from './live-state';

/** A dashboard variable the editor could not compute, or warns about. */
export interface VariableProblem {
  readonly file: string;
  /** The `VariableName`. */
  readonly variable: string;
  readonly reason: string;
  /** For a widget's variable, the `WidgetItem` instance showing it (see `BindingProblem`). */
  readonly widget?: string;
}

export interface LiveVariables {
  /** Each variable's current value by `VariableName`, in list order; the first of a name wins. */
  readonly values: ReadonlyMap<string, FormulaValue>;
  /** Each problem once. */
  readonly problems: VariableProblem[];
}

/**
 * Step one of a frame: computes `file`'s variables marked `EvaluateBeforeScreenRoles`, before the
 * screen is chosen. Pass the result to `computeScreen` for the same frame.
 */
export function computeVariablesBeforeScreenRoles(
  file: DashboardFile,
  testValues: TestValues,
  time: FrameTime,
  state: LiveState,
): LiveVariables {
  const last = state.rootScreenName;
  return computeVariables(
    {
      file,
      testValues,
      time,
      state,
      screenNames: { active: last, root: last },
      passed: new Map(),
      repeatIndices: [],
    },
    true,
  );
}

/** Computes, in list order, the variables of one step: before screen roles or after. */
export function computeVariables(frame: FormulaFrame, beforeScreenRoles: boolean): LiveVariables {
  const { file, state } = frame;
  const variables = file.dashboard.Variables?.DashboardVariables ?? [];
  const problems = new Map<string, VariableProblem>();
  const report = (variable: DashboardVariable, reason: string) => {
    const problem = { file: file.fileName, variable: variable.VariableName ?? '', reason };
    problems.set(JSON.stringify(Object.values(problem)), problem);
  };
  variables.forEach((variable, index) => {
    if ((variable.EvaluateBeforeScreenRoles ?? false) !== beforeScreenRoles) return;
    const current = variableState(state, variableKey(file, variable, index));
    const name = (variable.VariableName ?? '').toLowerCase();
    if (
      variable.OverrideWithParentDashboardVariableWhenAvailable === true &&
      frame.passed.has(name)
    ) {
      current.value = frame.passed.get(name) ?? null;
      current.computed = true;
      current.passed = true;
      current.failure = undefined;
      return;
    }
    if (current.passed === true) {
      // The user took the passed value away: the variable starts on its own one.
      current.passed = false;
      current.computed = false;
      current.value = null;
    }
    if (keepsOnlyValue(variable, current)) {
      // It is not computed again, so what made it fail stays true.
      for (const reason of current.problems) report(variable, reason);
      return;
    }
    current.computed = true;
    current.formula = beforeRenames(variable.ValueExpression);
    current.failure = undefined;
    current.problems = [];
    const result = computeVariable(
      variable,
      frame,
      current.memory,
      (reason) => {
        report(variable, reason);
      },
      (failure) => {
        current.failure = { ...failure, source: variable.ValueExpression?.Expression ?? '' };
      },
    );
    if ('value' in result) current.value = result.value;
    else {
      current.problems = [result.reason];
      report(variable, result.reason);
    }
  });
  return { values: variableValues(file, state), problems: [...problems.values()] };
}

/** Whether `EvaluateOnlyOnce` leaves the variable as it is: its formula has already been computed. */
export function keepsOnlyValue(variable: DashboardVariable, current: VariableState): boolean {
  return (
    variable.EvaluateOnlyOnce === true &&
    current.computed &&
    current.formula === beforeRenames(variable.ValueExpression)
  );
}

/** Computes one variable's formula: a dashboard variable, or one a `WidgetItem` passes. */
export function computeVariable(
  variable: DashboardVariable,
  frame: FormulaFrame,
  memory: FormulaMemory,
  undefinedVariable: (reason: string) => void,
  failed?: (failure: FormulaFailure) => void,
): FormulaResult {
  const formula = variable.ValueExpression;
  const interpreter = formula?.Interpreter ?? 0;
  if (interpreter === 1) {
    return { reason: 'JavaScript formulas are not supported; the variable keeps its value' };
  }
  if (interpreter !== 0) {
    return {
      reason: `formula Interpreter ${String(interpreter)} is unknown; the variable keeps its value`,
    };
  }
  const expression = formula?.Expression ?? '';
  if (expression.trim() === '') return { value: null };
  return computeFormula(expression, frame, memory, undefinedVariable, failed);
}

/** The current value of the file's variable at `index`; undefined when it never computed. */
export function computedValue(
  state: LiveState,
  file: DashboardFile,
  index: number,
): Pick<VariableState, 'value' | 'failure' | 'passed'> | undefined {
  const variable = file.dashboard.Variables?.DashboardVariables?.[index];
  const current = state.variables.get(variableKey(file, variable, index));
  if (current?.computed !== true) return undefined;
  const { value, failure } = current;
  return { value, ...(failure && { failure }), ...(current.passed && { passed: true }) };
}

/** The file's variables' current values in `state`, as `LiveVariables.values` lists them. */
export function variableValues(file: DashboardFile, state: LiveState): Map<string, FormulaValue> {
  const values = new Map<string, FormulaValue>();
  const seen = new Set<string>();
  (file.dashboard.Variables?.DashboardVariables ?? []).forEach((variable, index) => {
    const name = variable.VariableName ?? '';
    if (seen.has(name.toLowerCase())) return;
    seen.add(name.toLowerCase());
    values.set(name, state.variables.get(variableKey(file, variable, index))?.value ?? null);
  });
  return values;
}
