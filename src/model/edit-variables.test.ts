import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { DashboardPackage } from './dashboard';
import {
  addVariable,
  deleteVariable,
  moveVariable,
  setVariableExpression,
  setVariableFlag,
  variableNameProblem,
} from './edit-variables';
import { serializeDjson } from './export-djson';
import { parseDjson } from './parse-djson';
import { variableIdentity } from './variable-identity';

function dashboard(djson: string): DashboardPackage {
  const result = parseDjson(strToU8(djson), 'D.djson');
  if (!result.ok) throw new Error(result.error.message);
  const main = { fileName: 'D.djson', dashboard: result.value, metadata: null, images: null };
  return { folderName: 'D', main, widgets: [], fonts: [], otherFiles: [] };
}

const text = (pkg: DashboardPackage) => serializeDjson(pkg.main.dashboard);
const list = (pkg: DashboardPackage) => pkg.main.dashboard.Variables?.DashboardVariables ?? [];
const identity = (pkg: DashboardPackage, index: number) =>
  variableIdentity(list(pkg)[index], index);
const names = (pkg: DashboardPackage) => list(pkg).map((one) => one.VariableName);

const two =
  '{"Variables":{"Extra":1,"DashboardVariables":[{"Odd":2,"VariableName":"variable1","ValueExpression":{"Interpreter":1,"Expression":"a","More":3}},{"VariableName":"B"}]},"Screens":[]}';
const added =
  '{"VariableName":"Variable1","EvaluateOnlyOnce":false,"OverrideWithParentDashboardVariableWhenAvailable":true,"ValueExpression":{"Expression":""},"EvaluateBeforeScreenRoles":false}';

describe('adding a variable', () => {
  it('writes the object SimHub writes, first, in a file without one', () => {
    const { dashboardPackage } = addVariable(dashboard('{"Version":2,"Screens":[]}'), 'D.djson');

    expect(text(dashboardPackage)).toBe(
      `{"Variables":{"DashboardVariables":[${added}]},"Version":2,"Screens":[]}`,
    );
  });

  it('takes the first free number whatever the case, and keeps the rest as written', () => {
    const { dashboardPackage, identity: given } = addVariable(dashboard(two), 'D.djson');

    expect(names(dashboardPackage)).toEqual(['variable1', 'B', 'Variable2']);
    expect(identity(dashboardPackage, 2)).toBe(given);
    expect(text(dashboardPackage)).toBe(
      two.replace(
        '{"VariableName":"B"}',
        `{"VariableName":"B"},${added.replace('Variable1', 'Variable2')}`,
      ),
    );
  });
});

describe('editing variables', () => {
  const start = dashboard(two);
  const b = identity(start, 1);

  it('moves and deletes by identity', () => {
    const moved = moveVariable(start, 'D.djson', b, 0);
    expect(names(moved)).toEqual(['B', 'variable1']);
    expect(identity(moved, 0)).toBe(b);
    expect(names(deleteVariable(moved, 'D.djson', b))).toEqual(['variable1']);
  });

  it('changes a flag and a formula, keeping every other key and the order', () => {
    const first = identity(start, 0);
    const flagged = setVariableFlag(start, 'D.djson', first, 'EvaluateOnlyOnce', true);
    const written = setVariableExpression(flagged, 'D.djson', first, 'b');

    expect(text(written)).toBe(
      two.replace(
        '"Expression":"a","More":3}}',
        '"Expression":"b","More":3},"EvaluateOnlyOnce":true}',
      ),
    );
  });

  it('changes nothing when nothing differs', () => {
    expect(moveVariable(start, 'D.djson', b, 1)).toBe(start);
    expect(moveVariable(start, 'D.djson', b, 2)).toBe(start);
    expect(deleteVariable(start, 'D.djson', '#0')).toBe(start);
    expect(setVariableFlag(start, 'D.djson', b, 'EvaluateOnlyOnce', false)).toBe(start);
    expect(setVariableExpression(start, 'D.djson', b, '')).toBe(start);
  });
});

describe('a variable’s name', () => {
  const variables = [{ VariableName: 'Lap' }, { VariableName: 'Fuel' }];

  it.each([
    ['', 'A variable needs a name.'],
    ['  ', 'A variable needs a name.'],
    ['a]b', 'A name cannot hold “]”: formulas write it between square brackets.'],
    ['a\tb', 'A name cannot hold a tab or a line break.'],
    ['FUEL', 'Another variable is already called “Fuel”.'],
    ['lap', null],
    ['Lap time [s.1', null],
  ])('%j for the first', (name, problem) => {
    expect(variableNameProblem(variables, 0, name)).toBe(problem);
  });
});
