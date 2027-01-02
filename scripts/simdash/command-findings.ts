import { checkDashboard, type Finding } from '../../src/live/check-dashboard';
import { itemAtPath } from '../../src/model/containers';
import { ITEM_ID, type DashboardPackage } from '../../src/model/dashboard';
import { fileIdentity } from '../../src/model/file-identity';
import { screenIdentity } from '../../src/model/screen-identity';
import { passedName } from '../../src/model/received-values';
import { variableIdentity } from '../../src/model/variable-identity';

// A rename or a new sibling changes the printed location, not the item with the problem.
function key(pkg: DashboardPackage, finding: Finding) {
  const { screenIndex, path, severity, message, setting } = finding;
  const file = [pkg.main, ...pkg.widgets].find((one) => one.fileName === finding.file);
  if (!file) return JSON.stringify(finding);
  const screen = screenIndex === null ? undefined : file.dashboard.Screens?.[screenIndex];
  const item = path === null ? undefined : itemAtPath(screen?.Items ?? [], path);
  const variables = file.dashboard.Variables?.DashboardVariables ?? [];
  const variable = screenIndex === null && setting !== null ? passedName(setting) : null;
  const index =
    variable === null ? -1 : variables.findIndex((entry) => entry.VariableName === variable);
  return JSON.stringify([
    fileIdentity(file),
    screenIndex === null ? null : screenIdentity(screen, screenIndex),
    item?.[ITEM_ID] ?? path,
    index < 0 ? setting : variableIdentity(variables[index], index),
    severity,
    message,
  ]);
}

export function newFindings(before: DashboardPackage | null, after: DashboardPackage): Finding[] {
  const counts = new Map<string, number>();
  if (before) {
    for (const finding of checkDashboard(before, []).data) {
      const id = key(before, finding);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return checkDashboard(after, []).data.filter((finding) => {
    const id = key(after, finding);
    const count = counts.get(id) ?? 0;
    if (!count) return true;
    counts.set(id, count - 1);
    return false;
  });
}
