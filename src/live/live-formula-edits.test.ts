// What the live state keeps while a formula is added, typed and removed in the editor.
import { describe, expect, it } from 'vitest';
import type { DashboardPackage, Item } from '../model/dashboard';
import { updateItem } from '../model/edit-dashboard';
import { withFormula, withoutFormula } from '../model/edit-formula';
import { computeDashboardFrame } from './compute-frame';
import { createLiveState } from './live-state';

const item: Item = {
  kind: 'TextItem',
  props: {
    $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins',
    Text: 'written',
  },
};

const start: DashboardPackage = {
  folderName: 'Dash',
  main: {
    fileName: 'Dash.djson',
    dashboard: { Screens: [{ Items: [item] }] },
    metadata: null,
    images: null,
  },
  widgets: [],
  fonts: [],
  otherFiles: [],
};

function session() {
  const state = createLiveState();
  let current = start;
  return (change: (item: Item) => Item): unknown => {
    current = updateItem(current, 'Dash.djson', 0, '0', change);
    const { live } = computeDashboardFrame(
      current.main,
      current.widgets,
      'driving',
      null,
      { inputs: new Map(), field: [], hardware: new Map() },
      { nowMs: 0, random: () => 0 },
      state,
    );
    const shown = live?.screen.Items?.[0];
    return shown?.kind === 'TextItem' ? shown.props.Text : undefined;
  };
}

const typed = (text: string) => (edited: Item) => withFormula(edited, 'Text', text);

describe('a formula typed in the editor', () => {
  it('keeps its last good result while it has an error', () => {
    const frame = session();
    expect(frame(typed("'one'"))).toBe('one');
    expect(frame(typed("'one' +"))).toBe('one');
    expect(frame(typed("'one' + 'two'"))).toBe('onetwo');
  });

  it('shows the written value while it was never valid', () => {
    expect(session()(typed("'o"))).toBe('written');
  });

  it('gives the written value back when removed, and does not pass on the old result', () => {
    const frame = session();
    expect(frame(typed("'old'"))).toBe('old');
    expect(frame((edited) => withoutFormula(edited, 'Text'))).toBe('written');
    expect(frame(typed("'o"))).toBe('written');
  });
});
