// What a variable keeps in the live state while the list it is in is edited.
import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { int32, type FormulaValue } from '../formula/values';
import type { DashboardPackage } from '../model/dashboard';
import { addVariable, deleteVariable, moveVariable } from '../model/edit-variables';
import { parseDjson } from '../model/parse-djson';
import { renameVariable } from '../model/rename-variable';
import { variableIdentity } from '../model/variable-identity';
import { computeDashboardFrame } from './compute-frame';
import { createLiveState } from './live-state';

const variable = (VariableName: string, Expression: string, EvaluateOnlyOnce = false) => ({
  VariableName,
  EvaluateOnlyOnce,
  ValueExpression: { Expression },
});

function file(fileName: string, dashboard: object) {
  const result = parseDjson(strToU8(JSON.stringify(dashboard)), fileName);
  if (!result.ok) throw new Error(result.error.message);
  return { fileName, dashboard: result.value, metadata: null, images: null };
}

const dashboard = (variables: object[]): DashboardPackage => ({
  folderName: 'D',
  main: file('D.djson', {
    Variables: { DashboardVariables: variables },
    Screens: [{ Name: 'Main', InGameScreen: true, Items: [] }],
  }),
  widgets: [],
  fonts: [],
  otherFiles: [],
});

const identity = (pkg: DashboardPackage, index: number) =>
  variableIdentity(pkg.main.dashboard.Variables?.DashboardVariables?.[index], index);

/** Plays frames of whatever version of the dashboard it is given, on one live state. */
function player() {
  const state = createLiveState();
  let nowMs = 0;
  return ({ main }: DashboardPackage, x = 0): Record<string, FormulaValue> => {
    nowMs += 100;
    const frame = computeDashboardFrame(
      main,
      [],
      'driving',
      null,
      {
        inputs: new Map([['DataCorePlugin.GameData.x', int32(x)]]),
        field: [],
        hardware: new Map(),
      },
      { nowMs, random: () => 0 },
      state,
    );
    return Object.fromEntries(frame.live?.variables.values ?? []);
  };
}

const counter = (name: string) =>
  variable(name, `if(isnull([variable.${name}]), 0, [variable.${name}]) + 1`);

describe('a variable’s live value', () => {
  it('follows it through reorder, add, delete, rename and undo, never to a neighbour', () => {
    const start = dashboard([
      counter('count'),
      variable('once', '[x]', true),
      variable('moved', 'changed(1000, [x])'),
    ]);
    const play = player();
    play(start, 7);
    expect(play(start, 8)).toEqual({ count: int32(2), once: int32(7), moved: true });

    const moved = moveVariable(start, 'D.djson', identity(start, 2), 0);
    expect(play(moved, 8)).toEqual({ moved: true, count: int32(3), once: int32(7) });

    const added = addVariable(moved, 'D.djson').dashboardPackage;
    expect(play(added, 8)).toEqual({
      moved: true,
      count: int32(4),
      once: int32(7),
      Variable1: null,
    });

    const deleted = deleteVariable(added, 'D.djson', identity(added, 0));
    expect(play(deleted, 8)).toEqual({ count: int32(5), once: int32(7), Variable1: null });

    const renamed = renameVariable(
      deleted,
      'D.djson',
      identity(deleted, 1),
      'first',
    ).dashboardPackage;
    expect(play(renamed, 8)).toEqual({ count: int32(6), first: int32(7), Variable1: null });

    // Undo puts an earlier version back: what was deleted goes on where it was.
    expect(play(start, 8)).toEqual({ count: int32(7), once: int32(7), moved: true });
  });

  it('keeps a once-only result whose formula a rename rewrites, and through undo of that', () => {
    const start = dashboard([
      variable('source', '[x]'),
      variable('once', '[variable.source]', true),
    ]);
    const play = player();
    play(start, 1);

    const renamed = renameVariable(start, 'D.djson', identity(start, 0), 'other').dashboardPackage;

    expect(play(renamed, 2)).toEqual({ other: int32(2), once: int32(1) });
    expect(play(start, 3)).toEqual({ source: int32(3), once: int32(1) });
    expect(play(renamed, 4)).toEqual({ other: int32(4), once: int32(1) });
  });

  it('is new for those above it in the same frame and old for those below', () => {
    const start = dashboard([variable('below', '[variable.source]'), variable('source', '[x]')]);
    const play = player();
    play(start, 1);
    expect(play(start, 2)).toEqual({ below: int32(1), source: int32(2) });

    const reordered = moveVariable(start, 'D.djson', identity(start, 1), 0);

    expect(play(reordered, 3)).toEqual({ source: int32(3), below: int32(3) });
  });
});
