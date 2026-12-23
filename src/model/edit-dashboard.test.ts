import { strFromU8, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { INVALID_VALUES, type DashboardPackage, type Item } from './dashboard';
import { readDashboardFolder } from './dashboard-files';
import { renameItem, renameScreen, updateItem, updateScreen } from './edit-dashboard';
import { writeDashboardFolder } from './export-package';
import { parseDashboardFiles } from './parse-package';

const T = (name: string) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;

/** The main file's JSON; its undeclared keys and wrongly typed values are there on purpose. */
const mainJson = (names: { race?: string; deep?: string; dial?: string } = {}) => ({
  Unknown: { z: 1, a: [2] },
  BaseWidth: '800',
  Screens: [
    {
      Undeclared: 1,
      Name: names.race ?? 'Race',
      InGameScreen: 'yes',
      Items: [
        { $type: T('TextItem'), Name: 'first' },
        {
          $type: T('Layer'),
          Name: 'layer',
          Childrens: [
            { $type: T('TextItem'), Name: 'sibling' },
            {
              $type: T('GroupItem'),
              Childrens: [
                {
                  $type: T('TextItem'),
                  Zeta: true,
                  Left: '12',
                  Name: names.deep ?? 'deep',
                  Top: 3,
                  Bindings: { Text: { Mode: 2, Formula: { Expression: '1' } }, Bad: 7 },
                  Alpha: null,
                },
              ],
            },
          ],
        },
        { $type: T('DialGaugeItem'), Name: names.dial ?? 'dial', Childrens: [{ Name: 'raw' }] },
        { $type: T('TextItem'), Text: 'unnamed' },
      ],
    },
    { Name: 'Garage', Items: [] },
  ],
  Metadata: { ScreenCount: 2, Title: 'Test' },
});

const widgetJson = (name: string) => ({
  Screens: [{ Name: name, Items: [{ $type: T('TextItem'), Name: 'in widget' }] }],
});

function open(): DashboardPackage {
  const file = (path: string, json: unknown) => ({
    path: `Test/${path}`,
    bytes: strToU8(JSON.stringify(json)),
  });
  const read = readDashboardFolder([
    file('Test.djson', mainJson()),
    file('Test.djson.metadata', { ScreenCount: 2, InGameScreensIndexs: [0], Title: 'Test' }),
    file('A.djson', widgetJson('Page A')),
    file('B.djson', widgetJson('Page B')),
  ]);
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.dashboardPackage;
}

/** The exported files as text. */
const exported = (dashboardPackage: DashboardPackage) =>
  Object.fromEntries(
    writeDashboardFolder(dashboardPackage).map(({ path, bytes }) => [path, strFromU8(bytes)]),
  );

const itemsOf = (dashboardPackage: DashboardPackage): Item[] =>
  dashboardPackage.main.dashboard.Screens?.[0]?.Items ?? [];

const childrenOf = (item: Item | undefined): Item[] =>
  item?.kind === 'Layer' || item?.kind === 'GroupItem' ? (item.props.Childrens ?? []) : [];

describe('editing an item', () => {
  it('makes new objects of the item and what holds it only', () => {
    const before = open();
    const after = renameItem(before, 'Test.djson', 0, '1.1.0', 'renamed');

    expect(after.widgets).toBe(before.widgets);
    expect(after.fonts).toBe(before.fonts);
    expect(after.otherFiles).toBe(before.otherFiles);
    expect(after.main.metadata).toBe(before.main.metadata);
    expect(after.main.dashboard.Metadata).toBe(before.main.dashboard.Metadata);
    expect(after.main.dashboard.Screens?.[0]).not.toBe(before.main.dashboard.Screens?.[0]);
    expect(after.main.dashboard.Screens?.[1]).toBe(before.main.dashboard.Screens?.[1]);

    const [first, layer, dial, unnamed] = itemsOf(before);
    const [firstAfter, layerAfter, dialAfter, unnamedAfter] = itemsOf(after);
    expect(firstAfter).toBe(first);
    expect(layerAfter).not.toBe(layer);
    expect(dialAfter).toBe(dial);
    expect(unnamedAfter).toBe(unnamed);
    const [sibling, group] = childrenOf(layer);
    const [siblingAfter, groupAfter] = childrenOf(layerAfter);
    expect(siblingAfter).toBe(sibling);
    expect(groupAfter).not.toBe(group);
    const [deep] = childrenOf(group);
    const [deepAfter] = childrenOf(groupAfter);
    expect(deepAfter?.props['Name']).toBe('renamed');
    expect(deepAfter?.props['Bindings']).toBe(deep?.props['Bindings']);
    // The edited package itself is as it was.
    expect(deep?.props['Name']).toBe('deep');
  });

  it('exports the new name and everything else as it was, invalid values included', () => {
    const before = open();
    const after = renameItem(before, 'Test.djson', 0, '1.1.0', 'renamed');
    const [deep] = childrenOf(childrenOf(itemsOf(after)[1])[1]);
    if (deep?.kind !== 'TextItem') throw new Error('Expected the nested text');
    expect(deep.props[INVALID_VALUES]).toEqual([
      { key: 'Left', value: '12', precedingKey: 'Zeta' },
    ]);
    expect(exported(after)).toEqual({
      ...exported(before),
      'Test.djson': JSON.stringify(mainJson({ deep: 'renamed' })),
    });
  });

  it('edits an item of a widget file and leaves the other files alone', () => {
    const before = open();
    const after = renameItem(before, 'B.djson', 0, '0', 'renamed');
    expect(after.main).toBe(before.main);
    expect(after.widgets[0]).toBe(before.widgets[0]);
    expect(after.widgets[1]?.dashboard.Screens?.[0]?.Items?.[0]?.props['Name']).toBe('renamed');
  });

  it('renames an item the model does not understand, its raw children untouched', () => {
    const after = renameItem(open(), 'Test.djson', 0, '2', 'renamed');
    expect(exported(after)['Test.djson']).toBe(JSON.stringify(mainJson({ dial: 'renamed' })));
  });

  it('allows an empty name, and returns the same package for an unchanged one', () => {
    const before = open();
    expect(itemsOf(renameItem(before, 'Test.djson', 0, '0', ''))[0]?.props['Name']).toBe('');
    expect(renameItem(before, 'Test.djson', 0, '1.1.0', 'deep')).toBe(before);
    // An item without a name does not gain an empty one.
    expect(renameItem(before, 'Test.djson', 0, '3', '')).toBe(before);
    expect(updateItem(before, 'B.djson', 0, '0', (item) => item)).toBe(before);
  });

  it('rejects a place the dashboard does not have', () => {
    const dashboard = open();
    expect(() => renameItem(dashboard, 'Test.djson', 0, '9', 'x')).toThrow();
    expect(() => renameItem(dashboard, 'Test.djson', 0, '0.0', 'x')).toThrow();
    expect(() => renameItem(dashboard, 'Test.djson', 5, '0', 'x')).toThrow();
    expect(() => renameItem(dashboard, 'Nope.djson', 0, '0', 'x')).toThrow();
  });
});

describe('editing a screen', () => {
  it('shares its items and the other screens, and exports only the new name', () => {
    const before = open();
    const after = renameScreen(before, 'Test.djson', 0, 'Stint');
    expect(itemsOf(after)).toBe(itemsOf(before));
    expect(after.main.dashboard.Screens?.[1]).toBe(before.main.dashboard.Screens?.[1]);
    expect(after.widgets).toBe(before.widgets);
    // The metadata refers to screens by index, never by name, so it stays right.
    expect(exported(after)).toEqual({
      ...exported(before),
      'Test.djson': JSON.stringify(mainJson({ race: 'Stint' })),
    });
  });

  it('returns the same package for an unchanged screen', () => {
    const before = open();
    expect(renameScreen(before, 'Test.djson', 0, 'Race')).toBe(before);
    expect(updateScreen(before, 'A.djson', 0, (screen) => screen)).toBe(before);
  });
});
