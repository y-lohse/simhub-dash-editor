import { expect, it } from 'vitest';
import { newDashboard } from '../model/new-dashboard';
import { parseSets, tryFormula } from './try-formula';

function dashboard() {
  return newDashboard({
    name: 'Test',
    width: 800,
    height: 480,
    dashboardId: 'dash',
    screenId: 'screen',
  });
}

it('sweeps Rpms alongside a second list and a constant, one result per line', () => {
  expect(
    tryFormula(dashboard(), '[Rpms] / 1000 + [Fuel] + [Offset]', [
      'Offset=1',
      'Rpms=0,2000,4000',
      'Fuel=10,9,8',
    ]),
  ).toMatchObject({
    data: ['11', '12', '13'],
    text: '11\n12\n13',
  });
});

it('computes both phases of dashboard variables from scratch for each sample', () => {
  const pkg = dashboard();
  pkg.main.dashboard.Variables = {
    DashboardVariables: [
      {
        VariableName: 'N',
        ValueExpression: {
          Expression: 'if(isnull([variable.N]), 0, [variable.N]) + [variable.Start]',
        },
      },
      {
        VariableName: 'Start',
        EvaluateBeforeScreenRoles: true,
        EvaluateOnlyOnce: true,
        ValueExpression: { Expression: '[Rpms] / 1000' },
      },
    ],
  };
  expect(tryFormula(pkg, '[variable.n] + dashboardwidth()', ['Rpms=1000,3000'])).toMatchObject({
    text: '801\n803',
  });
  pkg.main.dashboard.Screens = [];
  expect(tryFormula(pkg, '[variable.n]', ['Rpms=2000'])).toMatchObject({ text: '2' });
});

it('starts time-based functions fresh and runs once without overrides', () => {
  expect(tryFormula(dashboard(), 'changed(500, [Rpms])', ['Rpms=1,2'])).toMatchObject({
    text: 'false\nfalse',
  });
  expect(tryFormula(dashboard(), '[Fuel] + 1', [])).toMatchObject({ text: '1' });
});

it('uses normalised render keys and preserves text, boolean and temporal controls', () => {
  expect(
    parseSets(['Gear=2', 'PushToPassActive=true', 'LastLapTime=1:23.456', 'Plugin.Mode=run']),
  ).toMatchObject({
    rows: [
      {
        values: {
          'DataCorePlugin.GameData.Gear': { type: 'text', value: '2' },
          'DataCorePlugin.GameData.PushToPassActive': { type: 'boolean', value: true },
          'DataCorePlugin.GameData.LastLapTime': { type: 'duration', ticks: 834560000n },
          'Plugin.Mode': { type: 'text', value: 'run' },
        },
      },
    ],
  });
  expect(
    tryFormula(dashboard(), '[DataCorePlugin.CurrentDateTime]', [
      'DataCorePlugin.CurrentDateTime=2027-01-02 12:34:56',
    ]),
  ).toMatchObject({ data: ['2027-01-02 12:34:56'], text: '2027-01-02 12:34:56' });
});

it.each([
  { sets: ['Rpms'], reason: 'Rpms=2000' },
  { sets: ['Rpms='], reason: 'expected a value' },
  { sets: ['Fuel=bad'], reason: 'finite number' },
  { sets: ['Rpms=1,2', 'Fuel=3,4,5'], reason: 'one value or 2' },
  { sets: ['Rpms=2', 'DataCorePlugin.GameData.Rpms=3'], reason: 'twice' },
  { sets: ['variable.X=1'], reason: 'input name' },
])('explains invalid --set $sets', ({ sets, reason }) => {
  expect(tryFormula(dashboard(), '1', sets)).toHaveProperty(
    'error',
    expect.stringContaining(reason),
  );
});

it('reports syntax errors, missing variables and the row that failed', () => {
  expect(tryFormula(dashboard(), '1 +', [])).toHaveProperty(
    'error',
    expect.stringContaining('syntax error'),
  );
  expect(tryFormula(dashboard(), '[variable.Bad]', [])).toHaveProperty(
    'error',
    expect.stringContaining('variable.bad'),
  );
  expect(tryFormula(dashboard(), 'if([Fuel] > 0, 1, missing())', ['Fuel=3,0'])).toHaveProperty(
    'text',
    expect.stringContaining('Row 2:'),
  );
});

it('reads the editor leaderboard in a first frame', () => {
  expect(tryFormula(dashboard(), 'drivername(1)', [])).toHaveProperty('text', '"Maya Reed"');
});

it('keeps successes after a failed row and marks the sweep failed', () => {
  const result = tryFormula(dashboard(), 'if([Fuel] > 0, [Fuel], missing())', ['Fuel=3,0,4']);
  expect(result).toHaveProperty('failed', true);
  if ('error' in result) throw new Error(result.error);
  expect(result.text).toMatch(/^3\nRow 2: .*missing.*\n4$/i);
  expect(result.data).toEqual(result.text.split('\n'));
});

it('continues past an invalid numeric value in a list', () => {
  expect(tryFormula(dashboard(), '[Fuel]', ['Fuel=3,bad,4'])).toHaveProperty(
    'text',
    expect.stringMatching(/^3\nRow 2: .*finite number.*\n4$/),
  );
});
