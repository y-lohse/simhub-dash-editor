import { describe, expect, it } from 'vitest';
import type { DashboardPackage, Item } from '../model/dashboard';
import { keptSelection } from './kept-selection';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';
const text: Item = {
  kind: 'TextItem',
  props: { $type: `${MODELS}.TextItem, SimHub.Plugins`, Name: 'text' },
};
const layer: Item = {
  kind: 'Layer',
  props: { $type: `${MODELS}.Layer, SimHub.Plugins`, Childrens: [text] },
};
const dashboardPackage: DashboardPackage = {
  folderName: 'Test',
  main: {
    fileName: 'Test.djson',
    dashboard: { Screens: [{ Items: [layer] }] },
    metadata: null,
    images: null,
  },
  widgets: [],
  fonts: [],
  otherFiles: [],
};
const at = (paths: string[], screenIndex = 0, fileName = 'Test.djson') => ({
  screen: { fileName, screenIndex },
  selection: { paths },
});

describe('keptSelection', () => {
  it('keeps a selection that has an item at its place', () => {
    for (const selection of [at(['0']), at(['0.0'])]) {
      expect(keptSelection(dashboardPackage, selection)).toBe(selection);
    }
  });

  it('clears one whose item, screen or file is not there', () => {
    for (const selection of [
      at(['1']),
      at(['0.1', '0.2']),
      at(['0.0.0']),
      at(['0'], 1),
      at(['0'], 0, 'Gone'),
    ]) {
      expect(keptSelection(dashboardPackage, selection)).toBeNull();
    }
    expect(keptSelection(dashboardPackage, null)).toBeNull();
  });

  it('keeps those of several items that are there', () => {
    expect(keptSelection(dashboardPackage, at(['0.0', '0.1']))).toEqual(at(['0.0']));
  });
});
