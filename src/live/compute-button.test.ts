import { describe, expect, it } from 'vitest';
import type { Binding, ButtonItem, DashboardFile, Item, TextItem } from '../model/dashboard';
import { findDashboardInputs } from '../model/input-finder';
import { computeScreen } from './compute-screen';
import { createLiveState } from './live-state';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

function formula(Expression: string): Binding {
  return { kind: 'Formula', props: { Mode: 2, Formula: { Expression } } };
}

const label: TextItem = {
  kind: 'TextItem',
  props: {
    $type: `${MODELS}.TextItem, SimHub.Plugins`,
    Visible: true,
    Left: 0,
    Top: 0,
    Width: 30,
    Height: 20,
    Text: 'written',
    Bindings: { Text: formula("'computed ' + [Gear]") },
  },
};

function button(Childrens: Item[]): ButtonItem {
  return {
    kind: 'ButtonItem',
    props: {
      $type: `${MODELS}.ButtonItem, SimHub.Plugins`,
      Visible: true,
      Left: 0,
      Top: 0,
      Width: 100,
      Height: 50,
      ChildsPositioning: 2,
      IsEnabled: true,
      Childrens,
      Bindings: { IsEnabled: formula('1 = 2') },
    },
  };
}

const file = (items: Item[]): DashboardFile => ({
  fileName: 'Main.djson',
  dashboard: { BaseWidth: 100, BaseHeight: 100, Screens: [{ Items: items }] },
  metadata: null,
  images: null,
});

describe('a button, computed', () => {
  it('runs its formulas and those of its items, laid out in a row, at any depth', () => {
    const drawn = { Items: [button([label, button([label])])] };
    const main: DashboardFile = { ...file([]), dashboard: { Screens: [drawn] } };
    const { screen } = computeScreen(
      main,
      drawn,
      [],
      { inputs: new Map([['DataCorePlugin.GameData.Gear', '3']]), field: [], hardware: new Map() },
      { nowMs: 0, random: () => 0 },
      createLiveState(),
      'driving',
    );
    const [outer] = screen.Items ?? [];
    if (outer?.kind !== 'ButtonItem') throw new Error('not a button');
    expect(outer.props.IsEnabled).toBe(false);
    const [first, inner] = outer.props.Childrens ?? [];
    if (first?.kind !== 'TextItem' || inner?.kind !== 'ButtonItem') throw new Error('not a button');
    const [nested] = inner.props.Childrens ?? [];
    if (nested?.kind !== 'TextItem') throw new Error('not a text');
    expect([first.props.Text, nested.props.Text]).toEqual(['computed 3', 'computed 3']);
    // The row places the inner button after the label.
    expect(inner.props.Left).toBe(30);
  });

  it('gives its inputs to the input finder', () => {
    const { inputs } = findDashboardInputs({
      folderName: 'Main',
      main: file([button([button([label])])]),
      widgets: [],
      fonts: [],
      otherFiles: [],
    });
    expect(inputs.map(({ name }) => name)).toEqual(['DataCorePlugin.GameData.Gear']);
  });
});
