// Adding, changing, reordering and deleting a file's dashboard variables. Renaming is in
// `rename-variable.ts`. The new variable's shape: docs/format/simhub-item-model.md, "Editing
// dashboard variables".
import type { Dashboard, DashboardPackage, DashboardVariable } from './dashboard';
import { updateFile } from './edit-dashboard';
import { asNewVariable, indexOfVariable, variableIdentity } from './variable-identity';

export const VARIABLE_FLAGS = [
  'EvaluateOnlyOnce',
  'EvaluateBeforeScreenRoles',
  'OverrideWithParentDashboardVariableWhenAvailable',
] as const;
export type VariableFlag = (typeof VARIABLE_FLAGS)[number];

/** Why the variable at `index` (-1 for a new one) cannot be called `name`; null when it can. */
export function variableNameProblem(
  variables: readonly DashboardVariable[],
  index: number,
  name: string,
): string | null {
  if (name.trim() === '') return 'A variable needs a name.';
  if (name.includes(']')) {
    return 'A name cannot hold “]”: formulas write it between square brackets.';
  }
  if (/\p{Cc}/u.test(name)) return 'A name cannot hold a tab or a line break.';
  const other = variables.find(
    (variable, i) => i !== index && variable.VariableName?.toLowerCase() === name.toLowerCase(),
  );
  return other === undefined
    ? null
    : `Another variable is already called “${other.VariableName ?? ''}”.`;
}

/** A variable of a file, or one a widget item passes. */
export function newDashboardVariable(name: string, expression: string): DashboardVariable {
  return asNewVariable({
    VariableName: name,
    EvaluateOnlyOnce: false,
    OverrideWithParentDashboardVariableWhenAvailable: true,
    ValueExpression: { Expression: expression },
    EvaluateBeforeScreenRoles: false,
  });
}

/** The package with a new variable at the end of the file's list, and that variable's identity. */
export function addVariable(
  dashboardPackage: DashboardPackage,
  fileName: string,
): { dashboardPackage: DashboardPackage; identity: string } {
  let identity = '';
  const added = updateVariables(dashboardPackage, fileName, (variables) => {
    let number = 1;
    while (variableNameProblem(variables, -1, `Variable${String(number)}`) !== null) number++;
    const variable = newDashboardVariable(`Variable${String(number)}`, '');
    identity = variableIdentity(variable, variables.length);
    return [...variables, variable];
  });
  return { dashboardPackage: added, identity };
}

export function deleteVariable(
  dashboardPackage: DashboardPackage,
  fileName: string,
  identity: string,
): DashboardPackage {
  return updateVariables(dashboardPackage, fileName, (variables) => {
    const index = indexOfVariable(variables, identity);
    return index < 0 ? variables : variables.toSpliced(index, 1);
  });
}

/** Puts the variable at the place `to` of the list. */
export function moveVariable(
  dashboardPackage: DashboardPackage,
  fileName: string,
  identity: string,
  to: number,
): DashboardPackage {
  return updateVariables(dashboardPackage, fileName, (variables) => {
    const from = indexOfVariable(variables, identity);
    const moved = variables[from];
    if (moved === undefined || from === to || to < 0 || to >= variables.length) return variables;
    return variables.toSpliced(from, 1).toSpliced(to, 0, moved);
  });
}

/** A missing flag is off. */
export function setVariableFlag(
  dashboardPackage: DashboardPackage,
  fileName: string,
  identity: string,
  flag: VariableFlag,
  on: boolean,
): DashboardPackage {
  return updateVariable(dashboardPackage, fileName, identity, (variable) =>
    (variable[flag] ?? false) === on ? variable : { ...variable, [flag]: on },
  );
}

export function setVariableExpression(
  dashboardPackage: DashboardPackage,
  fileName: string,
  identity: string,
  Expression: string,
): DashboardPackage {
  return updateVariable(dashboardPackage, fileName, identity, (variable) =>
    (variable.ValueExpression?.Expression ?? '') === Expression
      ? variable
      : { ...variable, ValueExpression: { ...variable.ValueExpression, Expression } },
  );
}

function updateVariable(
  dashboardPackage: DashboardPackage,
  fileName: string,
  identity: string,
  update: (variable: DashboardVariable) => DashboardVariable,
): DashboardPackage {
  return updateVariables(dashboardPackage, fileName, (variables) => {
    const index = indexOfVariable(variables, identity);
    const variable = variables[index];
    if (variable === undefined) return variables;
    const updated = update(variable);
    return updated === variable ? variables : variables.with(index, updated);
  });
}

/** A file without `Variables` gets the object first among its keys, where SimHub writes it. */
function updateVariables(
  dashboardPackage: DashboardPackage,
  fileName: string,
  update: (variables: DashboardVariable[]) => DashboardVariable[],
): DashboardPackage {
  return updateFile(dashboardPackage, fileName, (file) => {
    const { Variables } = file.dashboard;
    const variables = Variables?.DashboardVariables ?? [];
    const updated = update(variables);
    if (updated === variables) return file;
    const next = { ...Variables, DashboardVariables: updated };
    const dashboard: Dashboard =
      Variables === undefined
        ? { Variables: next, ...file.dashboard }
        : { ...file.dashboard, Variables: next };
    return { ...file, dashboard };
  });
}
