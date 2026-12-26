import { describe, expect, it } from 'vitest';
import { itemAtPath } from '../model/containers';
import { ITEM_ID, type DashboardPackage, type Item } from '../model/dashboard';
import { renameItem } from '../model/edit-dashboard';
import { insertItems, moveItems, removeItems } from '../model/edit-structure';
import { NO_GUIDES } from './guides';
import { changedTo, redone, startHistory, undone } from './history';
import { keptSelection, type ScreenSelection } from './kept-selection';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';
const FILE = 'Test.djson';
const text = (Name: string): Item => ({
  kind: 'TextItem',
  props: { $type: `${MODELS}.TextItem, SimHub.Plugins`, Name },
});
const layer = (Name: string, ...Childrens: Item[]): Item => ({
  kind: 'Layer',
  props: { $type: `${MODELS}.Layer, SimHub.Plugins`, Name, Childrens },
});
const place = (container: string, index: number, screenIndex = 0) => ({
  fileName: FILE,
  screenIndex,
  container,
  index,
});

const empty: DashboardPackage = {
  folderName: 'Test',
  main: {
    fileName: FILE,
    dashboard: { Screens: [{ Items: [] }, { Items: [] }] },
    metadata: null,
    images: null,
  },
  widgets: [],
  fonts: [],
  otherFiles: [],
};
const opened = insertItems(empty, place('', 0), [text('a'), layer('l', text('b')), text('c')]);

const at = (paths: string[], screenIndex = 0, fileName = FILE): ScreenSelection => ({
  screen: { fileName, screenIndex },
  selection: { paths },
  ids: null,
});

function namesOf(dashboardPackage: DashboardPackage, selected: ScreenSelection | null) {
  if (selected === null) return null;
  const screen = dashboardPackage.main.dashboard.Screens?.[selected.screen.screenIndex];
  return selected.selection.paths.map(
    (path) => itemAtPath(screen?.Items ?? [], path)?.props['Name'],
  );
}

describe('keptSelection', () => {
  it('keeps a selection whose items are at their places, the same object from then on', () => {
    for (const made of [at(['0']), at(['1.0']), at(['2', '0'])]) {
      const kept = keptSelection(opened, made);
      expect(kept?.selection).toBe(made.selection);
      expect(keptSelection(opened, kept)).toBe(kept);
      expect(keptSelection(renameItem(opened, FILE, 0, '0', 'x'), kept)).toBe(kept);
    }
  });

  it('clears one whose item, screen or file is not there', () => {
    for (const selection of [
      at(['3']),
      at(['1.1', '1.2']),
      at(['0.0']),
      at(['0'], 1),
      at(['0'], 0, 'Gone'),
    ]) {
      expect(keptSelection(opened, selection)).toBeNull();
    }
    expect(keptSelection(opened, null)).toBeNull();
  });

  it('keeps those of several items that are there', () => {
    expect(keptSelection(opened, at(['1.0', '1.1']))?.selection.paths).toEqual(['1.0']);
    const selected = keptSelection(opened, at(['2', '0']));
    const without = removeItems(opened, FILE, 0, ['0']);
    expect(namesOf(without, keptSelection(without, selected))).toEqual(['c']);
  });

  it('follows its items past an insertion, an undo and a redo, in the order chosen', () => {
    let selected = keptSelection(opened, at(['2', '0']));
    let history = startHistory(opened, NO_GUIDES);
    history = changedTo(history, {
      dashboardPackage: insertItems(opened, place('', 0), [text('new')]),
    });
    selected = keptSelection(history.present.dashboardPackage, selected);
    expect(selected?.selection.paths).toEqual(['3', '1']);
    history = undone(history);
    selected = keptSelection(history.present.dashboardPackage, selected);
    expect(selected?.selection.paths).toEqual(['2', '0']);
    selected = keptSelection(redone(history).present.dashboardPackage, selected);
    expect(selected?.selection.paths).toEqual(['3', '1']);
  });

  it('follows an item into a container and to another screen', () => {
    const selected = keptSelection(opened, at(['0']));
    const inLayer = moveItems(opened, FILE, 0, ['0'], place('1', 1));
    expect(keptSelection(inLayer, selected)?.selection.paths).toEqual(['0.1']);
    const onScreen = moveItems(opened, FILE, 0, ['0'], place('', 0, 1));
    expect(keptSelection(onScreen, selected)).toMatchObject({
      screen: { fileName: FILE, screenIndex: 1 },
      selection: { paths: ['0'] },
    });
  });

  it('does not pass on to the item that takes the place of a removed one, nor come back', () => {
    const selected = keptSelection(opened, at(['0']));
    const removed = removeItems(opened, FILE, 0, ['0']);
    expect(keptSelection(removed, selected)).toBeNull();
    const replaced = insertItems(removed, place('', 0), [text('a')]);
    expect(keptSelection(replaced, selected)).toBeNull();
  });

  it('stays in one container, that of the item chosen last', () => {
    const together = moveItems(opened, FILE, 0, ['0'], place('1', 0));
    const selected = keptSelection(together, at(['0.1', '0.0']));
    // Undoing the move takes `a` out of the layer again, and leaves `b` in it.
    const kept = keptSelection(opened, selected);
    expect(namesOf(opened, kept)).toEqual(['a']);
    expect(kept?.ids).toEqual([opened.main.dashboard.Screens?.[0]?.Items?.[0]?.[ITEM_ID]]);
  });
});
