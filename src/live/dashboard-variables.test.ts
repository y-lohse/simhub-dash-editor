import { describe, expect, it } from 'vitest';
import { int32, type FormulaValue } from '../formula/values';
import type { DashboardFile, DashboardVariable, Item, Screen, TextItem } from '../model/dashboard';
import { computeScreen, type LiveScreen } from './compute-screen';
import { computeVariablesBeforeScreenRoles, type VariableProblem } from './dashboard-variables';
import type { TestValues } from './live-formula';
import { createLiveState, type LiveState } from './live-state';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

type VariableOptions = Omit<DashboardVariable, 'VariableName' | 'ValueExpression'>;

function variable(name: string, expression: string, options: VariableOptions = {}) {
  return {
    VariableName: name,
    ValueExpression: { Expression: expression },
    EvaluateOnlyOnce: false,
    EvaluateBeforeScreenRoles: false,
    OverrideWithParentDashboardVariableWhenAvailable: true,
    ...options,
  };
}

function boundText(expression: string): TextItem {
  return {
    kind: 'TextItem',
    props: {
      $type: `${MODELS}.TextItem, SimHub.Plugins`,
      Name: 'label',
      Visible: true,
      Left: 0,
      Top: 0,
      Width: 100,
      Height: 20,
      Text: 'literal',
      Bindings: {
        Text: { kind: 'Formula', props: { Mode: 2, Formula: { Expression: expression } } },
      },
    },
  };
}

function dashboardFile(variables: DashboardVariable[], items: Item[] = []): DashboardFile {
  return {
    fileName: 'Test.djson',
    dashboard: {
      Variables: { DashboardVariables: variables },
      Screens: [
        { Name: 'Main', Items: items },
        { Name: 'Pit', Items: items },
      ],
    },
    metadata: null,
    images: null,
  };
}

function screenNamed(file: DashboardFile, name: string): Screen {
  const screen = file.dashboard.Screens?.find((candidate) => candidate.Name === name);
  if (!screen) throw new Error(`The test file has no screen ${name}`);
  return screen;
}

function testValues(inputs: Record<string, FormulaValue> = {}): TestValues {
  return {
    inputs: new Map(
      Object.entries(inputs).map(([name, value]) => [`DataCorePlugin.GameData.${name}`, value]),
    ),
    field: [],
    hardware: new Map(),
  };
}

interface FrameOptions {
  inputs?: Record<string, FormulaValue>;
  nowMs?: number;
  screen?: string;
}

/** Runs one frame per entry on one live state, returning each frame's result. */
function frames(file: DashboardFile, entries: FrameOptions[], state = createLiveState()) {
  return entries.map(({ inputs, nowMs = 0, screen = 'Main' }) =>
    computeScreen(
      file,
      screenNamed(file, screen),
      [],
      testValues(inputs),
      { nowMs, random: () => 0 },
      state,
      'driving',
    ),
  );
}

function values(result: LiveScreen): Record<string, FormulaValue> {
  return Object.fromEntries(result.variables.values);
}

function text(result: LiveScreen): unknown {
  const item = result.screen.Items?.[0];
  return item?.kind === 'TextItem' ? item.props.Text : undefined;
}

function variableProblem(name: string, reason: string): VariableProblem {
  return { file: 'Test.djson', variable: name, reason };
}

describe('dashboard variables', () => {
  it('reads variables above as computed this frame and those below as they were last frame', () => {
    const file = dashboardFile([
      variable('First', '[variable.Last]'),
      variable('Middle', '[Speed]'),
      variable('Last', '[variable.Middle] * 2'),
    ]);
    const [one, two] = frames(file, [
      { inputs: { Speed: int32(1) } },
      { inputs: { Speed: int32(5) } },
    ]);
    expect(one && values(one)).toEqual({ First: null, Middle: int32(1), Last: int32(2) });
    expect(two && values(two)).toEqual({ First: int32(2), Middle: int32(5), Last: int32(10) });
  });

  it('reads its own value from the last frame, null on the first, so a counter counts frames', () => {
    const file = dashboardFile([
      variable('N', 'if(isnull([variable.N]), 0, [variable.N]) + 1'),
      variable('Seen', 'isnull([variable.Seen])'),
    ]);
    const results = frames(file, [{}, {}, {}]);
    expect(results.map((result) => values(result))).toEqual([
      { N: int32(1), Seen: true },
      { N: int32(2), Seen: false },
      { N: int32(3), Seen: false },
    ]);
  });

  it('holds its value for as long as a condition is true', () => {
    const file = dashboardFile([variable('Held', 'if([Pit], [variable.Held], [Speed])')]);
    const results = frames(file, [
      { inputs: { Pit: false, Speed: int32(10) } },
      { inputs: { Pit: true, Speed: int32(20) } },
      { inputs: { Pit: true, Speed: int32(30) } },
      { inputs: { Pit: false, Speed: int32(40) } },
    ]);
    expect(results.map((result) => result.variables.values.get('Held'))).toEqual([
      int32(10),
      int32(10),
      int32(10),
      int32(40),
    ]);
  });

  it('computes an EvaluateOnlyOnce variable on the first frame only and keeps its value', () => {
    const file = dashboardFile([
      variable('Start', '[Speed]', { EvaluateOnlyOnce: true }),
      variable('Now', '[Speed]'),
    ]);
    const results = frames(file, [
      { inputs: { Speed: int32(3) } },
      { inputs: { Speed: int32(7) } },
      { inputs: { Speed: int32(9) } },
    ]);
    expect(results.map((result) => values(result))).toEqual([
      { Start: int32(3), Now: int32(3) },
      { Start: int32(3), Now: int32(7) },
      { Start: int32(3), Now: int32(9) },
    ]);
  });

  it('keeps the null of an EvaluateOnlyOnce variable that failed on the first frame', () => {
    const file = dashboardFile([variable('Start', '[Speed] * 2', { EvaluateOnlyOnce: true })]);
    const [, two] = frames(file, [{}, { inputs: { Speed: int32(3) } }]);
    expect(two && values(two)).toEqual({ Start: null });
  });

  it('reports why an EvaluateOnlyOnce variable failed on every frame, until its formula changes', () => {
    const state = createLiveState();
    const start = (expression: string) =>
      dashboardFile([variable('Start', expression, { EvaluateOnlyOnce: true })]);
    const failing = frames(start('[Speed] * 2'), [{}, { inputs: { Speed: int32(3) } }], state);
    const reason = variableProblem(
      'Start',
      'formula error: Null operand for *: a value is empty. Give it a default with isnull().',
    );
    expect(failing.map((result) => result.variables.problems)).toEqual([[reason], [reason]]);
    const [fixed] = frames(start('[Speed] * 3'), [{ inputs: { Speed: int32(3) } }], state);
    expect(fixed?.variables.problems).toEqual([]);
  });

  it('keeps its last value, and reports a problem, when its formula fails', () => {
    const file = dashboardFile([variable('Double', '[Speed] * 2')]);
    const [one, two, three] = frames(file, [
      { inputs: { Speed: int32(2) } },
      {},
      { inputs: { Speed: int32(4) } },
    ]);
    expect(one && values(one)).toEqual({ Double: int32(4) });
    expect(one?.variables.problems).toEqual([]);
    expect(two && values(two)).toEqual({ Double: int32(4) });
    expect(two?.variables.problems).toEqual([
      variableProblem(
        'Double',
        'formula error: Null operand for *: a value is empty. Give it a default with isnull().',
      ),
    ]);
    expect(three && values(three)).toEqual({ Double: int32(8) });
    expect(three?.variables.problems).toEqual([]);
  });

  it('is null when it fails on the first frame', () => {
    const file = dashboardFile([variable('Double', '[Speed] * 2')]);
    const [one] = frames(file, [{}]);
    expect(one && values(one)).toEqual({ Double: null });
    expect(one?.variables.problems).toEqual([
      variableProblem(
        'Double',
        'formula error: Null operand for *: a value is empty. Give it a default with isnull().',
      ),
    ]);
  });

  it('reads an undefined variable as null and reports it once, like the input finder', () => {
    const file = dashboardFile(
      [variable('Fallback', 'isnull([variable.Nope]) and isnull([variable.nope])')],
      [boundText("'x' + [variable.Nope]")],
    );
    const [one] = frames(file, [{}]);
    expect(one && values(one)).toEqual({ Fallback: true });
    expect(one?.variables.problems).toEqual([
      variableProblem(
        'Fallback',
        'variable.nope is read but never defined in Test.djson. Add it to the dashboard variables, or check the name.',
      ),
    ]);
    expect(one && text(one)).toBe('x');
    expect(one?.problems).toEqual([
      {
        file: 'Test.djson',
        screen: 'Main',
        item: 'TextItem "label"',
        property: 'Text',
        reason:
          'variable.nope is read but never defined in Test.djson. Add it to the dashboard variables, or check the name.',
      },
    ]);
  });

  it('gives bindings the values computed this frame', () => {
    const file = dashboardFile(
      [variable('Count', 'if(isnull([variable.Count]), 0, [variable.Count]) + 1')],
      [boundText("'lap ' + [variable.Count]")],
    );
    const results = frames(file, [{}, {}]);
    expect(results.map(text)).toEqual(['lap 1', 'lap 2']);
  });

  it('matches variable names without regard to case; the first of a name is the one read', () => {
    const file = dashboardFile(
      [
        variable('MyVar', '7'),
        variable('Copy', '[VARIABLE.myvar] + [Variable.MYVAR]'),
        variable('myvar', '100'),
      ],
      [boundText("prop('variable.MyVaR')")],
    );
    const [one] = frames(file, [{}]);
    expect(one && values(one)).toEqual({ MyVar: int32(7), Copy: int32(14) });
    expect(one && text(one)).toBe('7');
    expect(one?.variables.problems).toEqual([]);
  });

  it('keeps each variable its own memory for time-based functions', () => {
    const file = dashboardFile([
      variable('Always', 'changed(1000, [Speed])'),
      variable('Armed', 'if([Armed], changed(1000, [Speed]), false)'),
    ]);
    const results = frames(file, [
      { nowMs: 0, inputs: { Speed: int32(1), Armed: false } },
      { nowMs: 2000, inputs: { Speed: int32(2), Armed: true } },
      { nowMs: 2500, inputs: { Speed: int32(3), Armed: true } },
      { nowMs: 4000, inputs: { Speed: int32(3), Armed: true } },
    ]);
    expect(results.map((result) => values(result))).toEqual([
      { Always: false, Armed: false },
      { Always: true, Armed: false },
      { Always: true, Armed: true },
      { Always: false, Armed: false },
    ]);
  });

  it('reads null from a variable whose expression is empty, with no problem', () => {
    const file = dashboardFile([variable('Empty', '  ')]);
    const [one] = frames(file, [{}]);
    expect(one && values(one)).toEqual({ Empty: null });
    expect(one?.variables.problems).toEqual([]);
  });

  it('reports a JavaScript variable and keeps its value', () => {
    const file = dashboardFile([
      { VariableName: 'Js', ValueExpression: { Expression: 'return 1;', Interpreter: 1 } },
    ]);
    const [one] = frames(file, [{}]);
    expect(one && values(one)).toEqual({ Js: null });
    expect(one?.variables.problems).toEqual([
      variableProblem('Js', 'JavaScript formulas are not supported; the variable keeps its value'),
    ]);
  });
});

describe('variables before screen roles', () => {
  const time = { nowMs: 0, random: () => 0 };

  it('computes only the variables marked EvaluateBeforeScreenRoles', () => {
    const file = dashboardFile([
      variable('Early', '[Speed]', { EvaluateBeforeScreenRoles: true }),
      variable('Late', '[Speed]'),
    ]);
    const state = createLiveState();
    const before = computeVariablesBeforeScreenRoles(
      file,
      testValues({ Speed: int32(4) }),
      time,
      state,
    );
    expect(Object.fromEntries(before.values)).toEqual({ Early: int32(4), Late: null });
    const result = computeScreen(
      file,
      screenNamed(file, 'Main'),
      [],
      testValues({ Speed: int32(4) }),
      time,
      state,
      'driving',
      before,
    );
    expect(values(result)).toEqual({ Early: int32(4), Late: int32(4) });
  });

  it('computes them once a frame: in computeScreen, unless the caller passes its own result', () => {
    const file = dashboardFile([
      variable('Count', 'if(isnull([variable.Count]), 0, [variable.Count]) + 1', {
        EvaluateBeforeScreenRoles: true,
      }),
    ]);
    const state = createLiveState();
    const run = (passBefore: boolean) => {
      const before = passBefore
        ? computeVariablesBeforeScreenRoles(file, testValues(), time, state)
        : undefined;
      return computeScreen(
        file,
        screenNamed(file, 'Main'),
        [],
        testValues(),
        time,
        state,
        'driving',
        before,
      );
    };
    expect(values(run(false))).toEqual({ Count: int32(1) });
    expect(values(run(true))).toEqual({ Count: int32(2) });
    expect(values(run(false))).toEqual({ Count: int32(3) });
  });

  it('computes them before the others, so they read later-step variables from last frame', () => {
    const file = dashboardFile([
      variable('Late', '[Speed]'),
      variable('Early', '[variable.Late]', { EvaluateBeforeScreenRoles: true }),
    ]);
    const [one, two] = frames(file, [
      { inputs: { Speed: int32(1) } },
      { inputs: { Speed: int32(2) } },
    ]);
    expect(one && values(one)).toEqual({ Late: int32(1), Early: null });
    expect(two && values(two)).toEqual({ Late: int32(2), Early: int32(1) });
  });

  it('gives variables last frame’s screen as the root screen, and the chosen one after roles', () => {
    const file = dashboardFile(
      [
        variable('EarlyRoot', 'rootdashboardscreenname()', { EvaluateBeforeScreenRoles: true }),
        variable('EarlyActive', 'activescreenname()', { EvaluateBeforeScreenRoles: true }),
        variable('LateRoot', 'rootdashboardscreenname()'),
        variable('LateActive', 'activescreenname()'),
      ],
      [boundText('rootdashboardscreenname() + activescreenname()')],
    );
    const [one, two] = frames(file, [{ screen: 'Main' }, { screen: 'Pit' }]);
    expect(one && values(one)).toEqual({
      EarlyRoot: null,
      EarlyActive: null,
      LateRoot: null,
      LateActive: 'Main',
    });
    expect(two && values(two)).toEqual({
      EarlyRoot: 'Main',
      EarlyActive: 'Main',
      LateRoot: 'Main',
      LateActive: 'Pit',
    });
    expect(two && text(two)).toBe('PitPit');
  });

  it('reports the problems of both steps in the screen result', () => {
    const file = dashboardFile([
      variable('Early', '[Speed] * 2', { EvaluateBeforeScreenRoles: true }),
      variable('Late', '[Speed] * 3'),
    ]);
    const state: LiveState = createLiveState();
    const before = computeVariablesBeforeScreenRoles(file, testValues(), time, state);
    expect(before.problems).toEqual([
      variableProblem(
        'Early',
        'formula error: Null operand for *: a value is empty. Give it a default with isnull().',
      ),
    ]);
    const result = computeScreen(
      file,
      screenNamed(file, 'Main'),
      [],
      testValues(),
      time,
      state,
      'driving',
      before,
    );
    expect(result.variables.problems).toEqual([
      variableProblem(
        'Early',
        'formula error: Null operand for *: a value is empty. Give it a default with isnull().',
      ),
      variableProblem(
        'Late',
        'formula error: Null operand for *: a value is empty. Give it a default with isnull().',
      ),
    ]);
  });
});
