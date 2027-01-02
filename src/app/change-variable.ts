import type { DashboardFile, DashboardPackage } from '../model/dashboard';
import {
  fields,
  formulaProblem,
  indexIn,
  unexpected,
  type Fields,
  type Edited,
  type Refusal,
} from '../model/change-data';
import {
  addVariable,
  deleteVariable,
  moveVariable,
  setVariableExpression,
  setVariableFlag,
  variableNameProblem,
  VARIABLE_FLAGS,
} from '../model/edit-variables';
import { renameVariable } from '../model/rename-variable';
import { variableIdentity } from '../model/variable-identity';
import { renameNotice } from './rename-notice';
import { withLineEndingsOf } from './line-endings';

export function changeVariable(
  pkg: DashboardPackage,
  file: DashboardFile,
  data: Fields,
  allowErrors: boolean,
): Edited | Refusal {
  const { op, variable, name, formula, to } = data;
  const { fileName } = file;
  const list = file.dashboard.Variables?.DashboardVariables ?? [];
  const adding = op === 'addVariable';
  let index = -1;
  if (!adding) {
    if (typeof variable === 'string') {
      const matches = list.flatMap((entry, i) =>
        entry.VariableName?.toLowerCase() === variable.toLowerCase() ? [i] : [],
      );
      if (matches.length > 1)
        return { error: `Ambiguous variable "${variable}". Use an index: ${matches.join(', ')}.` };
      index = matches[0] ?? -1;
    } else if (indexIn(variable, list)) index = variable;
    if (index < 0)
      return {
        error: `No variable ${JSON.stringify(variable)} in ${fileName}. Use a name or index.`,
      };
  }
  const original = list[index];
  let identity = variableIdentity(original, index);
  if (op === 'deleteVariable') return { dashboardPackage: deleteVariable(pkg, fileName, identity) };
  if (op === 'moveVariable')
    return indexIn(to, list)
      ? { dashboardPackage: moveVariable(pkg, fileName, identity, to) }
      : { error: 'Expected a valid destination variable index (to).' };
  if (!adding && name === undefined && formula === undefined && data.flags === undefined)
    return { error: 'Give a name, formula or flags to change.' };
  if (name !== undefined) {
    if (typeof name !== 'string') return { error: 'Expected a variable name.' };
    const error = variableNameProblem(list, index, name);
    if (error) return { error };
  }
  if (formula !== undefined) {
    if (typeof formula !== 'string') return { error: 'Expected a formula string.' };
    if ((original?.ValueExpression?.Interpreter ?? 0) !== 0)
      return { error: 'Only NCalc formulas can be edited.' };
    const problem = formulaProblem(formula, allowErrors);
    if (problem) return problem;
  }
  const settings = data.flags === undefined ? {} : data.flags;
  if (!fields(settings)) return { error: 'Expected an object of variable flags.' };
  const extra = unexpected(settings, VARIABLE_FLAGS);
  if (extra) return extra;
  let dashboardPackage = pkg;
  const warnings: string[] = [];
  if (adding) {
    const added = addVariable(pkg, fileName);
    dashboardPackage = added.dashboardPackage;
    identity = added.identity;
  }
  if (typeof name === 'string') {
    const renamed = renameVariable(dashboardPackage, fileName, identity, name);
    dashboardPackage = renamed.dashboardPackage;
    const notice = renameNotice(original?.VariableName ?? '', name, renamed);
    if (notice) warnings.push(notice);
  }
  if (typeof formula === 'string')
    dashboardPackage = setVariableExpression(
      dashboardPackage,
      fileName,
      identity,
      withLineEndingsOf(formula, original?.ValueExpression?.Expression ?? ''),
    );
  for (const flag of VARIABLE_FLAGS) {
    const on = settings[flag];
    if (on === undefined) continue;
    if (typeof on !== 'boolean') return { error: `${flag} needs a boolean.` };
    dashboardPackage = setVariableFlag(dashboardPackage, fileName, identity, flag, on);
  }
  return { dashboardPackage, warnings };
}
