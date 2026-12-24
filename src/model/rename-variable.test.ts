import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { VARIABLE_IDENTITY, type DashboardFile, type DashboardPackage } from './dashboard';
import { serializeDjson } from './export-djson';
import { parseDjson } from './parse-djson';
import { renameVariable } from './rename-variable';
import { beforeRenames, variableIdentity } from './variable-identity';

const TYPE = (name: string) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;
const formula = (Expression: string) => ({ Expression });
const binding = (Expression: string) => ({ Mode: 2, Formula: formula(Expression) });
const variable = (VariableName: string, Expression: string) => ({
  VariableName,
  ValueExpression: formula(Expression),
});
const widgetItem = (FileName: string, passed: object[], extra: object = {}) => ({
  $type: TYPE('WidgetItem'),
  Name: 'inner',
  FileName,
  Variables: { DashboardVariables: passed },
  ...extra,
});

function file(fileName: string, dashboard: object): DashboardFile {
  const result = parseDjson(strToU8(JSON.stringify(dashboard)), fileName);
  if (!result.ok) throw new Error(result.error.message);
  return { fileName, dashboard: result.value, metadata: null, images: null };
}

function dashboard(main: object, ...widgets: [string, object][]): DashboardPackage {
  return {
    folderName: 'D',
    main: file('D.djson', main),
    widgets: widgets.map(([name, djson]) => file(name, djson)),
    fonts: [],
    otherFiles: [],
  };
}

const exported = (file: DashboardFile | undefined) =>
  file === undefined ? '' : serializeDjson(file.dashboard);

function rename(pkg: DashboardPackage, fileName: string, index: number, name: string) {
  const files = [pkg.main, ...pkg.widgets];
  const list = files.find((one) => one.fileName === fileName)?.dashboard.Variables;
  const identity = variableIdentity(list?.DashboardVariables?.[index], index);
  return renameVariable(pkg, fileName, identity, name);
}

// Every place a formula of one file can be.
const everywhere = (name: string) => ({
  Variables: {
    DashboardVariables: [
      variable(name, `[variable.${name}] + 1`),
      variable('Other', `[variable.${name}]`),
    ],
  },
  Unknown: 1,
  Screens: [
    {
      Name: 'Main',
      ScreenEnabledExpression: formula(`[variable.${name}] > 0`),
      OverlayTriggerExpression: formula(`[variable.${name}] < 0`),
      Items: [
        {
          $type: TYPE('TextItem'),
          Name: 'text',
          Bindings: { Text: binding(`'[variable.Lap]' + [variable.${name}]`) },
          BorderStyle: { Bindings: { BorderColor: binding(`[variable.${name}]`) } },
          TextPadding: { Bindings: { PaddingTop: binding(`[variable.${name}]`) } },
        },
        {
          $type: TYPE('GroupItem'),
          Name: 'group',
          GroupPadding: { Bindings: { PaddingLeft: binding(`[variable.${name}]`) } },
          ChildsMargin: { Bindings: { MarginLeft: binding(`[variable.${name}]`) } },
          Childrens: [
            {
              $type: TYPE('Layer'),
              Childrens: [
                {
                  $type: TYPE('RectangleItem'),
                  Bindings: {
                    Left: binding(`[variable.${name}]`),
                    BackgroundColor: { Mode: 4, Formula: formula(`[variable.${name}]`) },
                    Top: { Mode: 9, Formula: formula(`[variable.${name}]`) },
                  },
                },
              ],
            },
          ],
        },
        {
          $type: TYPE('NewItem'),
          Name: 'new',
          Bindings: { Value: binding(`[variable.${name}]`) },
          Childrens: [{ $type: TYPE('NewItem'), Trigger: formula(`[variable.${name}]`) }],
        },
        widgetItem('Other.djson', [variable('Passed', `[variable.${name}]`)]),
      ],
    },
  ],
});

describe('renaming a variable', () => {
  it('rewrites every formula of its file and nothing else', () => {
    const before = dashboard(everywhere('Lap'), ['Other.djson', everywhere('Lap')]);

    const { dashboardPackage, left, passedTwice } = rename(before, 'D.djson', 0, 'Tour');

    // `'[variable.Lap]'` is a text in both.
    expect(exported(dashboardPackage.main)).toBe(exported(file('D.djson', everywhere('Tour'))));
    expect(dashboardPackage.widgets[0]).toBe(before.widgets[0]);
    expect(left).toEqual([]);
    expect(passedTwice).toEqual([]);
  });

  it('keeps the variable’s identity, and marks a rewritten formula as the one it was', () => {
    const before = dashboard(everywhere('Lap'));
    const old = before.main.dashboard.Variables?.DashboardVariables ?? [];

    const once = rename(before, 'D.djson', 0, 'Tour').dashboardPackage;
    const twice = rename(once, 'D.djson', 0, 'Turn').dashboardPackage;

    const now = twice.main.dashboard.Variables?.DashboardVariables ?? [];
    expect(now.map((one) => one[VARIABLE_IDENTITY])).toEqual(
      old.map((one) => one[VARIABLE_IDENTITY]),
    );
    expect(beforeRenames(now[1]?.ValueExpression)).toBe(old[1]?.ValueExpression);
    // A later change of the text is a change again.
    const edited = { ...now[1]?.ValueExpression, Expression: '1' };
    expect(beforeRenames(edited)).toBe(edited);
  });

  it('renames the values widget items pass to a widget file, in any file and any case', () => {
    const passes = (name: string) => ({
      Screens: [
        {
          Items: [
            widgetItem('row.DJSON', [variable(name, `'${name}' + [variable.Value]`)]),
            {
              $type: TYPE('Layer'),
              Childrens: [widgetItem('Row.djson', [variable(name.toUpperCase(), '1')])],
            },
            { $type: TYPE('NewItem'), Childrens: [widgetItem('Row.djson', [variable(name, '2')])] },
            widgetItem('Else.djson', [variable('Value', '3')]),
          ],
        },
      ],
    });
    const before = dashboard(
      { Variables: { DashboardVariables: [variable('Value', '1')] }, ...passes('value') },
      ['Row.djson', { Variables: { DashboardVariables: [variable('Value', '2')] } }],
      ['Else.djson', passes('value')],
    );

    const { dashboardPackage } = rename(before, 'Row.djson', 0, 'Position');

    const written = (name: string) =>
      exported(file('D.djson', passes(name))).replaceAll('POSITION', 'Position');
    // The main file's own `Value`, which the passed formula reads, stays.
    expect(exported(dashboardPackage.main)).toContain(`"'value' + [variable.Value]"`);
    expect(exported(dashboardPackage.main)).toBe(
      exported(
        file('D.djson', {
          Variables: { DashboardVariables: [variable('Value', '1')] },
          ...passes('Position'),
        }),
      )
        .replaceAll(`'Position' +`, `'value' +`)
        .replaceAll('POSITION', 'Position'),
    );
    expect(exported(dashboardPackage.widgets[1])).toBe(
      written('Position').replaceAll(`'Position' +`, `'value' +`),
    );
  });

  it('names a widget item that already passed the new name', () => {
    const before = dashboard(
      {
        Screens: [
          {
            Name: 'Main',
            Items: [widgetItem('Row.djson', [variable('A', '1'), variable('B', '2')])],
          },
        ],
      },
      ['Row.djson', { Variables: { DashboardVariables: [variable('A', '0')] } }],
    );

    expect(rename(before, 'Row.djson', 0, 'b').passedTwice).toEqual(['D.djson › Main › “inner”']);
  });

  it('names the formulas it cannot rewrite, and leaves them', () => {
    const main = {
      Variables: {
        DashboardVariables: [
          variable('Lap', '1'),
          variable('Broken', '[variable.Lap] +'),
          variable('Unrelated', '[variable.Fuel] +'),
          {
            VariableName: 'Script',
            ValueExpression: {
              Expression: "return $prop('variable.lap');",
              Interpreter: 1,
            },
          },
          {
            VariableName: 'Silent',
            ValueExpression: { Expression: 'return 1;', Interpreter: 1 },
          },
          variable('Built', "prop('variable.' + [Name])"),
        ],
      },
      Screens: [
        {
          Name: 'Main',
          Items: [
            {
              $type: TYPE('TextItem'),
              Name: 'gear',
              BorderStyle: {
                Bindings: {
                  BorderColor: {
                    Mode: 2,
                    Formula: {
                      Expression: "return $prop('variable.' + n)",
                      Interpreter: 1,
                    },
                  },
                },
              },
            },
          ],
        },
      ],
    };

    const { dashboardPackage, left } = rename(dashboard(main), 'D.djson', 0, 'Tour');

    expect(left).toEqual([
      { place: 'D.djson › variable “Broken”', reason: 'syntax error' },
      { place: 'D.djson › variable “Script”', reason: 'JavaScript' },
      { place: 'D.djson › variable “Built”', reason: 'builds the name' },
      { place: 'D.djson › Main › “gear” › BorderStyle.BorderColor', reason: 'JavaScript' },
    ]);
    const text = exported(dashboardPackage.main);
    expect(text).toBe(exported(file('D.djson', main)).replace('"Lap"', '"Tour"'));
  });

  it('rewrites no formula when another variable above has the name', () => {
    const before = dashboard({
      Variables: { DashboardVariables: [variable('Lap', '1'), variable('lap', '[variable.Lap]')] },
    });

    const { dashboardPackage } = rename(before, 'D.djson', 1, 'Second');

    expect(exported(dashboardPackage.main)).toContain('"[variable.Lap]"');
    expect(exported(dashboardPackage.main)).toContain('"Second"');
  });

  it('changes nothing for the same name, and rewrites for another case of it', () => {
    const before = dashboard(everywhere('Lap'));

    expect(rename(before, 'D.djson', 0, 'Lap').dashboardPackage).toBe(before);
    expect(exported(rename(before, 'D.djson', 0, 'LAP').dashboardPackage.main)).toBe(
      exported(file('D.djson', everywhere('LAP'))).replace("'[variable.LAP]'", "'[variable.Lap]'"),
    );
  });
});
