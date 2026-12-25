import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readSimhubdash } from './dashboard-files';
import { findDashboardInputs, type FormulaLocation, type FormulaUse } from './input-finder';
import { parseDashboardFiles } from './parse-package';

const T = (name: string) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;

const formula = (expression: string) => ({ Formula: { Expression: expression }, Mode: 2 });

function text(name: string, expression: string, extra: Record<string, unknown> = {}) {
  return { $type: T('TextItem'), Name: name, Bindings: { Text: formula(expression) }, ...extra };
}

function screen(name: string, items: unknown[], extra: Record<string, unknown> = {}) {
  return { Name: name, ...extra, Items: items };
}

/** A package in the folder `Dash/`; `Dash.djson` is the main file. */
function find(files: Record<string, unknown>) {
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
  return findDashboardInputs(parsed.dashboardPackage);
}

function findInMain(expressions: string[]) {
  return find({
    'Dash.djson': {
      Screens: [
        screen(
          'Main',
          expressions.map((expression, index) => text(`t${String(index)}`, expression)),
        ),
      ],
    },
  });
}

/** `file | screen | item path | place`, written out by hand in the expectations below. */
function where(location: FormulaLocation): string {
  const screenText = location.screen
    ? `${String(location.screen.index)} ${location.screen.name ?? '?'}`
    : '-';
  const items = location.items.map((step) => `${String(step.index)}:${step.name ?? '?'}`).join('/');
  const place =
    location.place.kind === 'binding' || location.place.kind === 'screen'
      ? `${location.place.kind} ${location.place.property}`
      : `${location.place.kind} ${location.place.name}`;
  return [location.file, screenText, items || '-', place].join(' | ');
}

const at = (use: FormulaUse) => `${where(use.location)} @${String(use.position)}`;

describe('findDashboardInputs: where formulas live', () => {
  const result = find({
    'Dash.djson': {
      Variables: {
        DashboardVariables: [
          { VariableName: 'Lap', ValueExpression: { Expression: '[DashVariableIn]' } },
        ],
      },
      Screens: [
        screen(
          'Main',
          [
            text('text', '[TextIn]', {
              BorderStyle: { Bindings: { BorderColor: formula('[BorderIn]') } },
              TextPadding: { Bindings: { PaddingLeft: formula('[PaddingIn]') } },
            }),
            {
              $type: T('RectangleItem'),
              Name: 'ramp',
              Bindings: {
                BackgroundColor: {
                  Formula: { Expression: ' [RampIn]' },
                  StartColor: '#FF000000',
                  EndColor: '#FFFFFFFF',
                  Mode: 4,
                },
              },
            },
            {
              $type: T('Layer'),
              Name: 'layer',
              Bindings: { Visible: formula('[LayerIn]') },
              Childrens: [
                { $type: T('RectangleItem'), Name: 'first' },
                {
                  $type: T('GroupItem'),
                  Name: 'group',
                  GroupPadding: { Bindings: { PaddingTop: formula('[GroupPaddingIn]') } },
                  ChildsMargin: { Bindings: { MarginTop: formula('[MarginIn]') } },
                  Childrens: [text('in group', '[GroupChildIn]')],
                },
              ],
            },
            {
              $type: T('WidgetItem'),
              Name: 'widget',
              FileName: 'Widget.djson',
              Bindings: { Visible: formula('[WidgetItemIn]') },
              Variables: {
                DashboardVariables: [
                  { VariableName: 'Passed', ValueExpression: { Expression: '[PassedIn]' } },
                ],
              },
            },
          ],
          {
            ScreenEnabledExpression: { Expression: '[EnabledIn]' },
            OverlayTriggerExpression: { Expression: '[OverlayIn]' },
          },
        ),
      ],
    },
    'Widget.djson': {
      Screens: [
        screen('Page', []),
        screen('W', [text('wtext', '[WidgetFileIn] + [variable.Passed]')]),
      ],
    },
  });

  it('lists each input at the place its formula lives', () => {
    expect(
      result.inputs.map((input) => [
        input.name.replace('DataCorePlugin.GameData.', ''),
        ...input.uses.map(at),
      ]),
    ).toEqual([
      ['BorderIn', 'Dash.djson | 0 Main | 0:text | binding BorderStyle.BorderColor @0'],
      ['DashVariableIn', 'Dash.djson | - | - | dashboard variable Lap @0'],
      ['EnabledIn', 'Dash.djson | 0 Main | - | screen ScreenEnabledExpression @0'],
      ['GroupChildIn', 'Dash.djson | 0 Main | 2:layer/1:group/0:in group | binding Text @0'],
      [
        'GroupPaddingIn',
        'Dash.djson | 0 Main | 2:layer/1:group | binding GroupPadding.PaddingTop @0',
      ],
      ['LayerIn', 'Dash.djson | 0 Main | 2:layer | binding Visible @0'],
      ['MarginIn', 'Dash.djson | 0 Main | 2:layer/1:group | binding ChildsMargin.MarginTop @0'],
      ['OverlayIn', 'Dash.djson | 0 Main | - | screen OverlayTriggerExpression @0'],
      ['PaddingIn', 'Dash.djson | 0 Main | 0:text | binding TextPadding.PaddingLeft @0'],
      ['PassedIn', 'Dash.djson | 0 Main | 3:widget | widget variable Passed @0'],
      ['RampIn', 'Dash.djson | 0 Main | 1:ramp | binding BackgroundColor @1'],
      ['TextIn', 'Dash.djson | 0 Main | 0:text | binding Text @0'],
      ['WidgetFileIn', 'Widget.djson | 1 W | 0:wtext | binding Text @0'],
      ['WidgetItemIn', 'Dash.djson | 0 Main | 3:widget | binding Visible @0'],
    ]);
  });

  it('gives a location as file, screen, item path and place', () => {
    const input = result.inputs.find((entry) => entry.name.endsWith('.GroupChildIn'));
    expect(input?.uses).toEqual([
      {
        location: {
          file: 'Dash.djson',
          screen: { index: 0, name: 'Main' },
          items: [
            { index: 2, name: 'layer' },
            { index: 1, name: 'group' },
            { index: 0, name: 'in group' },
          ],
          place: { kind: 'binding', property: 'Text' },
        },
        position: 0,
      },
    ]);
  });

  it('reports a variable passed by a widget item as defined in the widget file', () => {
    expect(result.variables).toEqual([
      {
        file: 'Widget.djson',
        name: 'Passed',
        declared: false,
        passedBy: [
          {
            file: 'Dash.djson',
            screen: { index: 0, name: 'Main' },
            items: [{ index: 3, name: 'widget' }],
            place: { kind: 'widget variable', name: 'Passed' },
          },
        ],
        reads: [
          {
            location: {
              file: 'Widget.djson',
              screen: { index: 1, name: 'W' },
              items: [{ index: 0, name: 'wtext' }],
              place: { kind: 'binding', property: 'Text' },
            },
            position: 17,
          },
        ],
      },
    ]);
    expect(result.problems).toEqual([]);
  });
});

describe('findDashboardInputs: inputs', () => {
  it('merges short and long names, and lists unknown inputs with an unknown type', () => {
    const result = findInMain([
      '[SpeedKmh] + [DataCorePlugin.GameData.SpeedKmh]',
      "prop('SpeedKmh') + [MyPlugin.Thing] + [Mystery]",
    ]);
    expect(result.inputs.map((input) => [input.name, input.type, input.uses.map(at)])).toEqual([
      [
        'DataCorePlugin.GameData.Mystery',
        'unknown',
        ['Dash.djson | 0 Main | 1:t1 | binding Text @38'],
      ],
      [
        'DataCorePlugin.GameData.SpeedKmh',
        'decimal',
        [
          'Dash.djson | 0 Main | 0:t0 | binding Text @0',
          'Dash.djson | 0 Main | 0:t0 | binding Text @13',
          'Dash.djson | 0 Main | 1:t1 | binding Text @0',
        ],
      ],
      ['MyPlugin.Thing', 'unknown', ['Dash.djson | 0 Main | 1:t1 | binding Text @19']],
    ]);
  });

  it('reads every part of operators and conditionals', () => {
    const result = findInMain(['-[A] + ([B] ? [C] : [D])']);
    expect(
      result.inputs.map((input) => input.name.replace('DataCorePlugin.GameData.', '')),
    ).toEqual(['A', 'B', 'C', 'D']);
  });

  it('takes the type of a qualified built-in input from the standard list', () => {
    const result = findInMain(['[DataCorePlugin.Computed.Fuel_RemainingLaps]']);
    expect(result.inputs.map((input) => [input.name, input.type])).toEqual([
      ['DataCorePlugin.Computed.Fuel_RemainingLaps', 'decimal'],
    ]);
  });

  it('reports variables apart from inputs, including through prop', () => {
    const result = find({
      'Dash.djson': {
        Variables: {
          DashboardVariables: [{ VariableName: 'Lap', ValueExpression: { Expression: '1' } }],
        },
        Screens: [screen('Main', [text('t', "[variable.Lap] + prop('Variable.lap')")])],
      },
    });
    expect(result.inputs).toEqual([]);
    expect(
      result.variables.map((variable) => [
        variable.name,
        variable.declared,
        variable.reads.map(at),
      ]),
    ).toEqual([
      [
        'Lap',
        true,
        [
          'Dash.djson | 0 Main | 0:t | binding Text @0',
          'Dash.djson | 0 Main | 0:t | binding Text @17',
        ],
      ],
    ]);
  });

  it('reports prop with a computed name as a dynamic input name', () => {
    const result = findInMain(["prop('Spe' + [Unit])"]);
    expect(result.dynamicInputs.map(at)).toEqual(['Dash.djson | 0 Main | 0:t0 | binding Text @0']);
    expect(result.inputs.map((input) => input.name)).toEqual(['DataCorePlugin.GameData.Unit']);
  });

  it('skips empty expressions and bindings it does not model', () => {
    const result = find({
      'Dash.djson': {
        Screens: [
          screen(
            'Main',
            [
              {
                $type: T('TextItem'),
                Name: 't',
                Bindings: {
                  Text: formula('  '),
                  Visible: { Formula: { Expression: '[OddMode]' }, Mode: 1 },
                },
              },
              { $type: T('FancyItem'), Bindings: { Text: formula('[Opaque]') } },
            ],
            { ScreenEnabledExpression: { Expression: '' } },
          ),
        ],
      },
    });
    expect(result.inputs).toEqual([]);
    expect(result.problems).toEqual([]);
  });

  it('lists the main file first, then the widget files', () => {
    const result = find({
      'Dash.djson': { Screens: [screen('Main', [text('t', '[A]')])] },
      'Zeta.djson': { Screens: [screen('Z', [text('z', '[A]')])] },
      'Alpha.djson': { Screens: [screen('A', [text('a', '[A]')])] },
    });
    expect(result.inputs[0]?.uses.map((use) => use.location.file)).toEqual([
      'Dash.djson',
      'Alpha.djson',
      'Zeta.djson',
    ]);
  });
});

describe('findDashboardInputs: leaderboard and hardware calls', () => {
  it('lists leaderboard functions by lowercased name', () => {
    const result = findInMain([
      'DriverBestLap(1) + driversectorbest(2, 1, true)',
      'getplayerleaderboardposition() + driverbestlap(3)',
    ]);
    expect(result.leaderboard.map((entry) => [entry.name, entry.uses.map(at)])).toEqual([
      [
        'driverbestlap',
        [
          'Dash.djson | 0 Main | 0:t0 | binding Text @0',
          'Dash.djson | 0 Main | 1:t1 | binding Text @33',
        ],
      ],
      ['driversectorbest', ['Dash.djson | 0 Main | 0:t0 | binding Text @19']],
      ['getplayerleaderboardposition', ['Dash.djson | 0 Main | 1:t1 | binding Text @0']],
    ]);
  });

  it('lists hardware calls with their argument text and whether it is constant', () => {
    const result = findInMain([
      "GetControllerButtonState('Wheel', 3) and getcontrollerbuttonstate( 'Wheel',3 )",
      "getcontrolleraxis('Wheel', [Axis]) + gethidmessagebyte('Pad', -2, -1.5)",
    ]);
    expect(
      result.hardware.map((call) => [
        call.name,
        call.arguments,
        call.constantArguments,
        call.uses.map(at),
      ]),
    ).toEqual([
      [
        'getcontrolleraxis',
        ["'Wheel'", '[Axis]'],
        false,
        ['Dash.djson | 0 Main | 1:t1 | binding Text @0'],
      ],
      [
        'getcontrollerbuttonstate',
        ["'Wheel'", '3'],
        true,
        [
          'Dash.djson | 0 Main | 0:t0 | binding Text @0',
          'Dash.djson | 0 Main | 0:t0 | binding Text @41',
        ],
      ],
      [
        'gethidmessagebyte',
        ["'Pad'", '-2', '-1.5'],
        true,
        ['Dash.djson | 0 Main | 1:t1 | binding Text @37'],
      ],
    ]);
    expect(result.inputs.map((input) => input.name)).toEqual(['DataCorePlugin.GameData.Axis']);
  });

  it('treats an argument computed from an input or a call as not constant', () => {
    const result = findInMain(["getcontrollername(lcase('W'))", 'readtextfile(-[Index])']);
    expect(result.hardware.map((call) => [call.name, call.constantArguments])).toEqual([
      ['getcontrollername', false],
      ['readtextfile', false],
    ]);
  });
});

describe('findDashboardInputs: problems', () => {
  it('reports syntax errors with their position and does not read the formula further', () => {
    const result = findInMain(['[A] + ']);
    expect(
      result.problems.map((problem) => [problem.kind, where(problem.location), problem.position]),
    ).toEqual([['syntax error', 'Dash.djson | 0 Main | 0:t0 | binding Text', 6]]);
    expect(result.problems[0]?.message).not.toBe('');
    expect(result.inputs).toEqual([]);
  });

  it('reports unknown functions and still reads their arguments', () => {
    const result = findInMain(['1 + nosuch([A])']);
    expect(result.problems).toEqual([
      {
        kind: 'unknown function',
        message: 'Unknown function: nosuch. Find it in the Reference tab.',
        location: {
          file: 'Dash.djson',
          screen: { index: 0, name: 'Main' },
          items: [{ index: 0, name: 't0' }],
          place: { kind: 'binding', property: 'Text' },
        },
        position: 4,
      },
    ]);
    expect(result.inputs.map((input) => input.name)).toEqual(['DataCorePlugin.GameData.A']);
  });

  it('reports wrong argument counts with the accepted counts', () => {
    const result = findInMain([
      'round(1)',
      'format(1)',
      'in(1)',
      'abs(1, 2)',
      "getcontrollerbuttonstate('Wheel')",
      'driverbestlap()',
    ]);
    expect(
      result.problems.map((problem) => [
        problem.kind,
        problem.message,
        problem.location.items[0]?.name,
      ]),
    ).toEqual([
      ['wrong argument count', 'round takes 2 arguments, not 1. Add 1.', 't0'],
      ['wrong argument count', 'format takes 2 or 3 arguments, not 1. Add 1.', 't1'],
      ['wrong argument count', 'in takes at least 2 arguments, not 1. Add 1.', 't2'],
      ['wrong argument count', 'abs takes 1 argument, not 2. Remove 1.', 't3'],
      ['wrong argument count', 'getcontrollerbuttonstate takes 2 arguments, not 1. Add 1.', 't4'],
      ['wrong argument count', 'driverbestlap takes 1 argument, not 0. Add 1.', 't5'],
    ]);
    expect(result.hardware).toEqual([]);
    expect(result.leaderboard).toEqual([]);
  });

  it('reports unknown driver fields and does not list them as leaderboard fields', () => {
    const result = findInMain([
      'driverfoo(1)',
      'driversectorfoo(1, 2, true)',
      'driverbest(1)',
      'driversectorshortname(1, 2, true)',
      "drivergamespecificdata(1, 'x')",
    ]);
    expect(
      result.problems.map((problem) => [problem.kind, problem.message, problem.position]),
    ).toEqual([
      ['unknown driver field', expect.stringContaining('Unknown driver field: driverfoo.'), 0],
      [
        'unknown driver field',
        expect.stringContaining('Unknown driver field: driversectorfoo.'),
        0,
      ],
      ['unknown driver field', expect.stringContaining('Unknown driver field: driverbest.'), 0],
      [
        'unknown driver field',
        expect.stringContaining('Unknown driver field: driversectorshortname.'),
        0,
      ],
    ]);
    expect(result.leaderboard.map((entry) => entry.name)).toEqual(['drivergamespecificdata']);
  });

  it('reports each read of a variable that is never defined', () => {
    const result = find({
      'Dash.djson': {
        Variables: {
          DashboardVariables: [
            { VariableName: 'Known', ValueExpression: { Expression: '[variable.Gone]' } },
          ],
        },
        Screens: [screen('Main', [text('t', '[variable.known] + 2 * [variable.Gone]')])],
      },
    });
    expect(
      result.problems.map((problem) => [
        problem.kind,
        problem.message,
        at({ location: problem.location, position: problem.position ?? -1 }),
      ]),
    ).toEqual([
      [
        'undefined variable',
        'variable.Gone is read but never defined in Dash.djson. Add it to the dashboard variables, or check the name.',
        'Dash.djson | - | - | dashboard variable Known @0',
      ],
      [
        'undefined variable',
        'variable.Gone is read but never defined in Dash.djson. Add it to the dashboard variables, or check the name.',
        'Dash.djson | 0 Main | 0:t | binding Text @23',
      ],
    ]);
    expect(
      result.variables.map((variable) => [
        variable.name,
        variable.declared,
        variable.passedBy.length,
      ]),
    ).toEqual([
      ['Gone', false, 0],
      ['Known', true, 0],
    ]);
  });

  it('keeps variables per file: a widget does not see its parent dashboard variables', () => {
    const result = find({
      'Dash.djson': {
        Variables: {
          DashboardVariables: [{ VariableName: 'Shared', ValueExpression: { Expression: '1' } }],
        },
        Screens: [
          screen('Main', [
            {
              $type: T('WidgetItem'),
              Name: 'w',
              FileName: 'widget.DJSON',
              Variables: {
                DashboardVariables: [
                  { VariableName: 'Given', ValueExpression: { Expression: '[variable.Shared]' } },
                ],
              },
            },
          ]),
        ],
      },
      'Widget.djson': {
        Screens: [screen('W', [text('t', '[variable.Shared] + [variable.given]')])],
      },
    });
    expect(
      result.variables.map((variable) => [
        variable.file,
        variable.name,
        variable.declared,
        variable.passedBy.length,
      ]),
    ).toEqual([
      ['Dash.djson', 'Shared', true, 0],
      ['Widget.djson', 'Given', false, 1],
      ['Widget.djson', 'Shared', false, 0],
    ]);
    expect(result.problems.map((problem) => [problem.kind, where(problem.location)])).toEqual([
      ['undefined variable', 'Widget.djson | 0 W | 0:t | binding Text'],
    ]);
  });

  it('reports a variable passed to a widget that never reads it, not to a missing file', () => {
    const result = find({
      'Dash.djson': {
        Screens: [
          screen('Main', [
            {
              $type: T('Layer'),
              Name: 'corner',
              Childrens: [
                {
                  $type: T('WidgetItem'),
                  Name: 'brake',
                  FileName: 'Brake.djson',
                  Variables: {
                    DashboardVariables: [
                      { VariableName: 'Wear', ValueExpression: { Expression: '1' } },
                      { VariableName: 'Temp', ValueExpression: { Expression: '2' } },
                    ],
                  },
                },
              ],
            },
            {
              $type: T('WidgetItem'),
              Name: 'lost',
              FileName: 'Missing.djson',
              Variables: {
                DashboardVariables: [{ VariableName: 'X', ValueExpression: { Expression: '1' } }],
              },
            },
          ]),
        ],
      },
      'Brake.djson': {
        Variables: {
          DashboardVariables: [
            { VariableName: 'Damage', ValueExpression: { Expression: '0' } },
            { VariableName: 'Temp', ValueExpression: { Expression: '0' } },
          ],
        },
        Screens: [screen('B', [text('t', '[variable.Damage] + [variable.Temp]')])],
      },
    });
    expect(result.problems).toEqual([
      {
        kind: 'unused widget variable',
        message: 'Wear is passed to Brake.djson, which never reads variable.Wear',
        location: {
          file: 'Dash.djson',
          screen: { index: 0, name: 'Main' },
          items: [
            { index: 0, name: 'corner' },
            { index: 0, name: 'brake' },
          ],
          place: { kind: 'widget variable', name: 'Wear' },
        },
        position: null,
      },
    ]);
    expect(
      result.variables.map((variable) => [
        variable.name,
        variable.declared,
        variable.passedBy.length,
      ]),
    ).toEqual([
      ['Damage', true, 0],
      ['Temp', true, 1],
    ]);
  });

  it('reports JavaScript formulas as unsupported without reading them', () => {
    const result = find({
      'Dash.djson': {
        Screens: [
          screen('Main', [
            {
              $type: T('TextItem'),
              Name: 'js',
              Bindings: {
                Text: {
                  Formula: { JSExt: 0, Interpreter: 1, Expression: "return $prop('Rpms')" },
                  Mode: 2,
                },
              },
            },
          ]),
        ],
      },
    });
    expect(result.problems).toEqual([
      {
        kind: 'javascript',
        message: 'JavaScript formulas are not supported',
        location: {
          file: 'Dash.djson',
          screen: { index: 0, name: 'Main' },
          items: [{ index: 0, name: 'js' }],
          place: { kind: 'binding', property: 'Text' },
        },
        position: null,
      },
    ]);
    expect(result.inputs).toEqual([]);
  });
});
