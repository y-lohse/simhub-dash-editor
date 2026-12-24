import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readSimhubdash } from './dashboard-files';
import { countFormulaErrors } from './formula-errors';
import { parseDashboardFiles } from './parse-package';

const RECTANGLE = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.RectangleItem, SimHub.Plugins';

const rectangle = (formulas: Record<string, object>) => ({
  $type: RECTANGLE,
  Bindings: Object.fromEntries(
    Object.entries(formulas).map(([property, Formula]) => [property, { Formula, Mode: 2 }]),
  ),
});

function count(files: Record<string, unknown>) {
  const read = readSimhubdash(
    zipSync(
      Object.fromEntries(
        Object.entries(files).map(([path, value]) => [
          `Dash/${path}`,
          strToU8(JSON.stringify(value)),
        ]),
      ),
    ),
  );
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return countFormulaErrors(parsed.dashboardPackage);
}

describe('countFormulaErrors', () => {
  it('counts each formula with an error once, in every file and place', () => {
    expect(
      count({
        'Dash.djson': {
          Screens: [
            {
              ScreenEnabledExpression: { Expression: '1 +' },
              Items: [
                rectangle({
                  Left: { Expression: 'nope(1) + nope(2)' },
                  Top: { Expression: 'abs(1, 2)' },
                  Width: { Expression: '1' },
                }),
              ],
            },
          ],
        },
        'Widget.djson': {
          Variables: {
            DashboardVariables: [{ VariableName: 'a', ValueExpression: { Expression: "'open" } }],
          },
          Screens: [{ Items: [rectangle({ Left: { Expression: 'driverfoo(1)' } })] }],
        },
      }),
    ).toBe(5);
  });

  it('counts neither JavaScript, blank formulas nor what only depends on the values', () => {
    expect(
      count({
        'Dash.djson': {
          Screens: [
            {
              Items: [
                rectangle({
                  Left: { Expression: 'return 1 +', Interpreter: 1 },
                  Top: { Expression: '  ' },
                  Width: { Expression: '[variable.never] + [NotAnInput]' },
                }),
              ],
            },
          ],
        },
      }),
    ).toBe(0);
  });
});
