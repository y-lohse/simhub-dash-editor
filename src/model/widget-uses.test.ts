import { describe, expect, it } from 'vitest';
import type { DashboardFile, DashboardPackage, Item } from './dashboard';
import { asNewItem } from './item-identity';
import { countWidgetUses, wayToWidget } from './widget-uses';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

const widget = (FileName: string): Item => ({
  kind: 'WidgetItem',
  props: { $type: `${MODELS}.WidgetItem, SimHub.Plugins`, FileName },
});
const group = (...Childrens: Item[]): Item => ({
  kind: 'GroupItem',
  props: { $type: `${MODELS}.GroupItem, SimHub.Plugins`, Childrens },
});
const unknown: Item = {
  kind: 'Opaque',
  props: {
    $type: 'Some.Models.Holder, Plugin',
    Childrens: [
      { $type: `${MODELS}.WidgetItem, SimHub.Plugins`, FileName: 'dial.DJSON' },
      { $type: `${MODELS}.TextItem, SimHub.Plugins`, FileName: 'Dial.djson' },
    ],
  },
};

const file = (fileName: string, ...screens: Item[][]): DashboardFile => ({
  fileName,
  dashboard: { Screens: screens.map((items) => ({ Items: items.map(asNewItem) })) },
  metadata: null,
  images: null,
});
const dashboard = (main: Item[][], ...widgets: DashboardFile[]): DashboardPackage => ({
  folderName: 'Main',
  main: file('Main.djson', ...main),
  widgets,
  fonts: [],
  otherFiles: [],
});
const places = (dashboardPackage: DashboardPackage, fileName: string) =>
  wayToWidget(dashboardPackage, fileName).map(
    (use) => `${use.fileName} ${String(use.screenIndex)} ${use.path}`,
  );

const dial = file('Dial.djson', []);

describe('the items showing a widget file', () => {
  it('counts them in all files, containers and spellings', () => {
    const open = dashboard(
      [
        [widget('Dial.djson'), group(group(widget('DIAL.djson'))), unknown],
        [widget('Other.djson')],
      ],
      dial,
      file('Other.djson', [widget('dial.djson')], [widget('Dial.djson')]),
    );
    expect(countWidgetUses(open, 'Dial.djson')).toBe(5);
    expect(countWidgetUses(open, 'Other.djson')).toBe(1);
    expect(countWidgetUses(open, 'Main.djson')).toBe(0);
  });

  it('finds the first one, the main file before the others', () => {
    const open = dashboard(
      [[widget('Outer.djson')], [group(widget('dial.djson')), widget('Dial.djson')]],
      dial,
      file('Outer.djson', [widget('Dial.djson')]),
    );
    expect(places(open, 'Dial.djson')).toEqual(['Main.djson 1 0.0']);
  });

  it('leads through the widgets that hold it', () => {
    const open = dashboard(
      [[], [widget('Outer.djson')]],
      dial,
      file('Unused.djson', [widget('Dial.djson')]),
      file('Middle.djson', [widget('Dial.djson')]),
      file('Outer.djson', [], [group(widget('Middle.djson'))]),
    );
    expect(places(open, 'Dial.djson')).toEqual([
      'Main.djson 1 0',
      'Outer.djson 1 0.0',
      'Middle.djson 0 0',
    ]);
    expect(places(open, 'Unused.djson')).toEqual([]);
  });

  it('starts at the item’s own file when the dashboard shows none, also in a cycle', () => {
    const open = dashboard(
      [[]],
      file('A.djson', [widget('B.djson')]),
      file('B.djson', [widget('A.djson')]),
    );
    expect(places(open, 'A.djson')).toEqual(['B.djson 0 0']);
  });
});
