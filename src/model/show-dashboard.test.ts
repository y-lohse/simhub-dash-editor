import { describe, expect, it } from 'vitest';
import type { DashboardPackage, Item, Screen } from './dashboard';
import { withItemFormula } from './item-formulas';
import { newLayer } from './new-containers';
import { findShownItem, showDashboard } from './show-dashboard';

const label: Item = {
  kind: 'TextItem',
  props: {
    $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins',
    Name: 'Speed',
    Left: 0,
    Top: 4,
    Width: 80,
    Height: 20,
    Text: 'Stopped',
    TextPadding: { PaddingLeft: 3 },
    Bindings: {
      Text: {
        kind: 'Formula',
        props: { Mode: 2, Formula: { Expression: '[SpeedKmh]' }, FormatString: '0.0' },
      },
    },
  },
};
const speed = withItemFormula(label, 'BorderStyle.BorderColor', '[Variable.Colour]');
const layer = newLayer('Readouts');
layer.props.Childrens = [speed];
const screen: Screen = { Name: 'Race', Items: [layer] };
const pkg: DashboardPackage = {
  folderName: 'Dash',
  fonts: [{ family: 'Track', path: '_SHFonts/track.ttf', bytes: new Uint8Array() }],
  otherFiles: [],
  main: {
    fileName: 'Dash.djson',
    metadata: null,
    images: null,
    dashboard: {
      BaseWidth: 800,
      BaseHeight: 480,
      Screens: [screen, { Name: 'Pit' }],
      Variables: {
        DashboardVariables: [{ VariableName: 'Colour', ValueExpression: { Expression: "'red'" } }],
      },
      Images: [{ Name: 'Flag' }],
    },
  },
  widgets: [
    {
      fileName: 'Dial.djson',
      metadata: null,
      images: null,
      dashboard: { Screens: [{ Name: 'Race', Items: [label] }] },
    },
  ],
};

describe('findShownItem', () => {
  it('resolves a nested name or zero-based path to the same model item', () => {
    for (const selector of ['Speed', '0.0']) {
      expect(findShownItem(screen, selector)).toEqual({ path: '0.0', item: speed });
    }
  });

  it('lists every matching path and still accepts an explicit path', () => {
    const repeated = { Items: [layer, label, label] };
    expect(findShownItem(repeated, 'Speed')).toHaveProperty(
      'error',
      expect.stringContaining('0.0, 1, 2'),
    );
    expect(findShownItem(repeated, '1')).toEqual({ path: '1', item: label });
  });

  it.each(['0.', '0.1', 'missing'])('refuses missing item %s', (selector) => {
    expect(findShownItem(screen, selector)).toHaveProperty(
      'error',
      expect.stringContaining(selector),
    );
  });
});

describe('showDashboard', () => {
  it('lists dashboard contents without binary files', () => {
    const shown = showDashboard(pkg, null, null, null);
    if ('error' in shown) throw new Error(shown.error);
    for (const word of ['800×480', 'Race', 'Pit', 'Dial.djson', 'Colour', 'Track', 'Flag']) {
      expect(shown.text).toContain(word);
    }
    expect(shown.data).toMatchObject({
      screens: [{ name: 'Race' }, { name: 'Pit' }],
      widgets: ['Dial.djson'],
      pictures: [{ Name: 'Flag' }],
    });
    expect(JSON.stringify(shown.data)).not.toContain('bytes');
  });

  it('shows a short tree with every bound property but no expressions', () => {
    const shown = showDashboard(pkg, 'Race', null, null);
    expect(shown).toMatchObject({
      text: 'Race\n0 Readouts (Layer)\n  0.0 Speed (TextItem) [0,4,80,20] fx: Text, BorderStyle.BorderColor',
      data: {
        items: [{ path: '0' }, { path: '0.0', formulas: ['Text', 'BorderStyle.BorderColor'] }],
      },
    });
    expect(showDashboard(pkg, '0', null, null)).toEqual(shown);
  });

  it('includes written values, omitted defaults and full formulas in detail', () => {
    const shown = showDashboard(pkg, 'Race', 'Speed', null);
    if ('error' in shown) throw new Error(shown.error);
    expect(shown.data).toMatchObject({
      path: '0.0',
      settings: {
        Text: 'Stopped',
        FontSize: 20,
        Opacity: 100,
        'TextPadding.PaddingLeft': 3,
        'TextPadding.PaddingRight': 0,
        'BorderStyle.BorderTop': 0,
      },
      formulas: {
        Text: { Formula: { Expression: '[SpeedKmh]' }, FormatString: '0.0' },
        'BorderStyle.BorderColor': { Formula: { Expression: '[Variable.Colour]' } },
      },
    });
    expect(shown.text).toContain('FontSize=20');
    expect(shown.text).toContain('[Variable.Colour]');
    expect(showDashboard(pkg, '0', '0.0', null)).toEqual(shown);
    expect(speed.props).not.toHaveProperty('FontSize');
  });

  it('shows passed widget formulas and preserves unsupported bindings', () => {
    const widget = withItemFormula(
      {
        kind: 'WidgetItem',
        props: {
          $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.WidgetItem, SimHub.Plugins',
        },
      },
      'Variables.Rate',
      '[Rpms]',
    );
    const raw = { Level: { Mode: 9, Formula: { Expression: '[Fuel]' } } };
    const unknown: Item = { kind: 'Opaque', props: { $type: 'Custom', Bindings: raw, Extra: 42 } };
    const main = { ...pkg.main, dashboard: { Screens: [{ Items: [widget, unknown] }] } };
    expect(showDashboard({ ...pkg, main }, '0', '0', null)).toMatchObject({
      data: { formulas: { 'Variables.Rate': { Formula: { Expression: '[Rpms]' } } } },
    });
    expect(showDashboard({ ...pkg, main }, '0', '1', null)).toMatchObject({
      data: { type: 'Custom', settings: { Extra: 42 }, formulas: raw },
    });
  });

  it('uses the widget file rather than the main screen of the same name', () => {
    expect(showDashboard(pkg, 'Race', 'Speed', 'Dial.djson')).toMatchObject({
      data: { path: '0' },
    });
    expect(showDashboard(pkg, null, null, 'missing')).toHaveProperty(
      'error',
      expect.stringContaining('Dial.djson'),
    );
  });

  it('gives screen choices and refuses an unscoped item', () => {
    expect(showDashboard(pkg, 'Other', null, null)).toEqual({
      error: 'No screen "Other". Screens: 0: Race, 1: Pit.',
    });
    expect(showDashboard(pkg, null, 'Speed', null)).toHaveProperty(
      'error',
      expect.stringContaining('--screen'),
    );
  });
});

it('shows screen roles, activation and variable formulas in both formats', () => {
  const main = {
    ...pkg.main,
    dashboard: {
      ...pkg.main.dashboard,
      Screens: [
        {
          ...screen,
          InGameScreen: true,
          PitScreen: true,
          ScreenEnabledExpression: { Expression: '[Fuel]>0' },
        },
        { Name: 'Stopped', IdleScreen: true },
      ],
    },
  };
  const result = showDashboard({ ...pkg, main }, null, null, null);
  if ('error' in result) throw new Error(result.error);
  expect(result.text).toMatch(/Race.*Driving.*Pits.*\[Fuel\]>0/);
  expect(result.text).toContain('Stopped (Idle)');
  expect(result.text).toContain("Colour = 'red'");
  expect(result.data).toMatchObject({
    screens: [{ roles: ['Driving', 'Pits'], formula: '[Fuel]>0' }, { roles: ['Idle'] }],
    variables: [{ VariableName: 'Colour', ValueExpression: { Expression: "'red'" } }],
  });
});
it('groups font faces and omits the widget list when inspecting a widget', () => {
  const result = showDashboard(
    {
      ...pkg,
      fonts: [
        ...pkg.fonts,
        { family: 'Track', path: '_SHFonts/bold.ttf', bytes: new Uint8Array() },
      ],
    },
    null,
    null,
    'Dial.djson',
  );
  if ('error' in result) throw new Error(result.error);
  expect(result.text).not.toContain('Widgets:');
  expect(result.data).not.toHaveProperty('widgets');
  expect(result.text.match(/Track/g)).toHaveLength(1);
  expect(result.data).toHaveProperty('fonts', ['Track']);
});

it('shows the settings of the file and of each screen that are not the usual ones', () => {
  const plain = { AllowOverlays: true, BackgroundColor: '#00FFFFFF', RenderingSkip: 0 };
  const main = {
    ...pkg.main,
    metadata: { Title: 'Race Dash', Author: null },
    dashboard: {
      ...pkg.main.dashboard,
      BackgroundColor: '#FF000000',
      Screens: [
        {
          ...plain,
          Name: 'Race',
          InGameScreen: true,
          AllowOverlays: false,
          BackgroundColor: '#FF102030',
          Background: 'Flag',
          BackgroundLayerScreenId: 'grid',
          ForegroundLayerScreenId: 'gone',
        },
        { ...plain, Name: 'Grid', ScreenId: 'grid', IsBackgroundLayer: true },
        { ...plain, Name: 'Fuel', IsOverlayLayer: true, OverlayMinDuration: 3 },
      ],
    },
  };
  const result = showDashboard({ ...pkg, main }, null, null, null);
  if ('error' in result) throw new Error(result.error);
  const lines = result.text.split('\n');
  expect(lines.slice(0, 4)).toEqual([
    'Dash.djson 800×480',
    'Title="Race Dash"',
    'BackgroundColor="#FF000000"',
    'Screens:',
  ]);
  expect(lines.slice(4, 7)).toEqual([
    '0: Race (Driving) BackgroundScreen="Grid" ForegroundScreen="missing screen gone" AllowOverlays=false BackgroundColor="#FF102030" Background="Flag"',
    '1: Grid (Background)',
    '2: Fuel (Overlay) OverlayMinDuration=3',
  ]);
  expect(result.data).toMatchObject({
    settings: { Title: 'Race Dash', BackgroundColor: '#FF000000' },
    screens: [{ kind: 'normal' }, { kind: 'background', settings: {} }, { kind: 'overlay' }],
  });
});
