import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { DashboardFile, DashboardPackage } from '../model/dashboard';
import { parseDjson } from '../model/parse-djson';
import { checkDashboard } from './check-dashboard';

function file(fileName: string, items: object[], extra: object = {}): DashboardFile {
  const json = {
    BaseWidth: 100,
    BaseHeight: 60,
    Screens: [{ Name: 'Race', Items: items }],
    ...extra,
  };
  const result = parseDjson(strToU8(JSON.stringify(json)), fileName);
  if (!result.ok) throw new Error(result.error.message);
  return { fileName, dashboard: result.value, metadata: null, images: null };
}
function pkg(items: object[], widgets: DashboardFile[] = []): DashboardPackage {
  return {
    folderName: 'Dash',
    main: file('Dash.djson', items),
    widgets,
    fonts: [],
    otherFiles: [],
  };
}
function item(kind: string, props: object) {
  return {
    $type: `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${kind}, SimHub.Plugins`,
    Left: 0,
    Top: 0,
    Width: 10,
    Height: 10,
    ...props,
  };
}
const binding = (Expression: string) => ({ Mode: 2, Formula: { Expression } });

describe('checkDashboard', () => {
  it('finds formula errors inside an unused widget file with the exact nested place', () => {
    const widget = file('Flags.djson', [
      item('Layer', {
        Childrens: [
          item('RectangleItem', {
            Name: 'Flag',
            BorderStyle: { Bindings: { BorderTop: binding('badFunction(1)') } },
          }),
        ],
      }),
    ]);
    const { data, text } = checkDashboard(pkg([], [widget]), []);
    expect(data[0]?.message).toMatch(/badFunction/i);
    expect(data).toMatchObject([
      {
        severity: 'error',
        file: 'Flags.djson',
        screen: 'Race',
        screenIndex: 0,
        path: '0.0',
        name: 'Flag',
        setting: 'BorderStyle.BorderTop',
      },
    ]);
    expect(text).toContain('Flags.djson › 0 Race › 0.0 › Flag › BorderStyle.BorderTop');
  });
  it('orders errors before import warnings and notes and identifies non-item formulas', () => {
    const dashboard = pkg([]);
    dashboard.main = file('Dash.djson', [], {
      Variables: {
        DashboardVariables: [
          { VariableName: 'limit', ValueExpression: { Expression: 'abs(1,2)' } },
        ],
      },
      Screens: [
        {
          ScreenEnabledExpression: { Expression: '1 +' },
          Items: [item('RectangleItem', { Left: -1 })],
        },
      ],
    });
    const { data, text } = checkDashboard(dashboard, ['Unreadable sidecar']);
    expect(data.map((f) => [f.severity, f.setting])).toEqual([
      ['error', 'Variables.limit'],
      ['error', 'ScreenEnabledExpression'],
      ['warning', null],
      ['note', 'Left/Top/Width/Height'],
    ]);
    expect(text).toContain('Unreadable sidecar');
  });
  it('checks fonts, pictures in the owning file, and widgets by name', () => {
    const widget = file('Panel.djson', [item('EllipseItem', { EllipseBackgroundImage: 'logo' })]);
    const dashboard = pkg(
      [
        item('TextItem', { Font: 'Absent' }),
        item('WidgetItem', { FileName: 'PANEL.DJSON', InitialScreenIndex: 0 }),
        item('WidgetItem', { FileName: 'Gone.djson' }),
        item('ButtonItem', { Image: 'None', PressedImage: 'pressed' }),
        item('ImageItem', { Image: 'logo' }),
      ],
      [widget],
    );
    dashboard.main.dashboard.Images = [
      { Name: 'logo', Extension: '.png' },
      { Name: 'pressed', Extension: '.png' },
    ];
    dashboard.main.images = [{ path: 'logo.png', bytes: new Uint8Array([1]) }];
    const { data, text } = checkDashboard(dashboard, []);
    expect(data.map((f) => [f.file, f.path, f.setting])).toEqual([
      ['Dash.djson', '0', 'Font'],
      ['Dash.djson', '2', 'FileName'],
      ['Dash.djson', '3', 'PressedImage'],
      ['Panel.djson', '0', 'EllipseBackgroundImage'],
    ]);
    expect(text).toContain('Absent');
    expect(text).toContain('Gone.djson');
  });
  it('checks backgrounds and unsupported items, modes, targets and interpreters even when hidden', () => {
    const dash = pkg([
      item('UnknownItem', { Name: 'Mystery' }),
      item('RectangleItem', {
        Visible: false,
        Bindings: {
          Missing: binding('1'),
          Left: { Mode: 42 },
          Top: { Mode: 2, Formula: { Expression: 'return 1', Interpreter: 1 } },
          Width: { Mode: 4, Formula: { Expression: '1' } },
        },
      }),
    ]);
    const screen = dash.main.dashboard.Screens?.[0];
    if (!screen) throw new Error('Missing screen');
    screen.Background = 'missing';
    const { data, text } = checkDashboard(dash, []);
    expect(data.map((f) => f.setting).sort()).toEqual([
      '$type',
      'Background',
      'Left',
      'Missing',
      'Top',
      'Width',
    ]);
    expect(text).toContain('JavaScript');
    expect(text).toContain('UnknownItem');
    expect(text).toContain('SimHub ignores');
  });
  it('suggests a binding target and reports undrawn image effects', () => {
    const { text } = checkDashboard(
      pkg([
        item('ImageItem', { CustomEffect: 3, Bindings: { Widht: binding('1') } }),
        item('ArcGaugeItem', { GaugeImage: 'fill' }),
      ]),
      [],
    );
    expect(text).toContain('Did you mean Width?');
    expect(text).toContain('CustomEffect');
    expect(text).toContain('does not draw images on arc gauges');
  });
  it('distinguishes partial and total overflow in screen coordinates after grouping and rotation', () => {
    const { data } = checkDashboard(
      pkg([
        item('GroupItem', {
          Left: 90,
          Childrens: [item('RectangleItem', { Left: 5 }), item('RectangleItem', { Left: 10 })],
        }),
        item('RectangleItem', { Width: 20, Rotation: 90 }),
        item('RectangleItem', { Left: -10 }),
      ]),
      [],
    );
    expect(data.every((f) => f.severity === 'note')).toBe(true);
    expect(data.map((f) => [f.path, f.message])).toEqual([
      ['0.0', 'Item is partly outside the screen.'],
      ['0.1', 'Item is wholly outside the screen.'],
      ['1', 'Item is partly outside the screen.'],
      ['2', 'Item is wholly outside the screen.'],
    ]);
  });
  it('gives a clear all-clear for a fitting box and a known input', () => {
    expect(
      checkDashboard(
        pkg([
          item('RectangleItem', {
            Left: 90,
            Top: 50,
            Bindings: { Left: binding('[Rpms]') },
          }),
        ]),
        [],
      ),
    ).toEqual({ data: [], text: 'No findings.' });
  });
});

it('notes each unknown input once, at its first use', () => {
  const text = (expression: string) =>
    item('RectangleItem', { Name: 'bar', Bindings: { Width: binding(expression) } });
  const { data } = checkDashboard(pkg([text('[Rpsm]+[Rpms]'), text('[Rpsm]+[My.Plugin]')]), []);
  expect(data).toMatchObject([
    { severity: 'note', path: '0', name: 'bar', setting: 'Width' },
    { severity: 'note', path: '1', name: 'bar', setting: 'Width' },
  ]);
  expect(data[0]?.message).toMatch(/Rpsm.*Did you mean.*Rpms.*Read in 2 places/);
  expect(data[1]?.message).toMatch(/My\.Plugin is not a standard input/);
});

it('distinguishes unbundled Windows families from other missing fonts', () => {
  const { data } = checkDashboard(
    pkg(['Segoe UI', 'ARIAL', 'Consolas', 'Race Custom'].map((Font) => item('TextItem', { Font }))),
    [],
  );
  expect(data.map((f) => [f.path, f.severity])).toEqual([
    ['3', 'warning'],
    ['0', 'note'],
    ['1', 'note'],
    ['2', 'note'],
  ]);
});
