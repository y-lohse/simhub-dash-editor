import { strFromU8, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { childItems, itemAtPath, itemsWithPaths, SCREEN } from './containers';
import {
  INVALID_VALUES,
  ITEM_ID,
  type DashboardPackage,
  type Item,
  type JsonObject,
} from './dashboard';
import { readDashboardFolder } from './dashboard-files';
import { insertItems, isInside, moveItems, removeItems, type ItemPlace } from './edit-structure';
import { writeDashboardFolder } from './export-package';
import { newGroupItem, newLayer } from './new-containers';
import { parseDashboardFiles } from './parse-package';

const T = (name: string) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;
const FILE = 'Test.djson';

const text = (Name: string): JsonObject => ({ $type: T('TextItem'), Name });
/** Undeclared keys, a wrongly typed value and an odd key order, on purpose. */
const odd = (Name: string): JsonObject => ({
  $type: T('TextItem'),
  Zeta: { b: 1, a: [2] },
  Left: '12',
  Name,
  Top: 3,
  Alpha: null,
});
const layer = (Name: string, ...Childrens: JsonObject[]): JsonObject => ({
  $type: T('Layer'),
  Undeclared: 1,
  Childrens,
  Name,
});
const group = (Name: string, ...Childrens: JsonObject[]): JsonObject => ({
  $type: T('GroupItem'),
  Width: 'wide',
  Childrens,
  Name,
});
const button: JsonObject = { $type: T('ButtonItem'), Name: 'button', Childrens: [{ Name: 'raw' }] };

const race = [
  text('a'),
  layer('layer', text('b'), odd('c'), group('group', text('d'), text('e'))),
  button,
  odd('f'),
];
const garage = [text('g'), layer('empty')];

const mainJson = (first: JsonObject[], second: JsonObject[]): JsonObject => ({
  Unknown: 1,
  Screens: [
    { Odd: true, Name: 'Race', InGameScreen: 'yes', Items: first },
    { Name: 'Garage', Items: second },
    { Name: 'Bare' },
  ],
  Images: [],
});

function open(first = race, second = garage): DashboardPackage {
  const file = (path: string, json: unknown) => ({
    path: `Test/${path}`,
    bytes: strToU8(JSON.stringify(json)),
  });
  const read = readDashboardFolder([
    file(FILE, mainJson(first, second)),
    file('Widget.djson', { Screens: [{ Items: [text('in widget')] }] }),
  ]);
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.dashboardPackage;
}

function exported(dashboardPackage: DashboardPackage, fileName = FILE): string {
  const found = writeDashboardFolder(dashboardPackage).find(({ path }) => path === fileName);
  if (found === undefined) throw new Error('The test names a file that is not there');
  return strFromU8(found.bytes);
}

const expectExport = (dashboardPackage: DashboardPackage, first = race, second = garage) => {
  expect(exported(dashboardPackage)).toBe(JSON.stringify(mainJson(first, second)));
};

const itemsOf = ({ main }: DashboardPackage, screenIndex = 0): Item[] =>
  main.dashboard.Screens?.[screenIndex]?.Items ?? [];
const at = (dashboardPackage: DashboardPackage, path: string, screenIndex = 0): Item => {
  const item = itemAtPath(itemsOf(dashboardPackage, screenIndex), path);
  if (item === undefined) throw new Error(`The test names an item that is not there: ${path}`);
  return item;
};
const place = (container: string, index: number, screenIndex = 0): ItemPlace => ({
  fileName: FILE,
  screenIndex,
  container,
  index,
});
const move = (dashboardPackage: DashboardPackage, paths: string[], to: ItemPlace) =>
  moveItems(dashboardPackage, FILE, 0, paths, to);
const names = (items: readonly Item[]) => items.map(({ props }) => props['Name']);
const idsOf = (dashboardPackage: DashboardPackage) =>
  [0, 1].flatMap((screenIndex) =>
    itemsWithPaths(itemsOf(dashboardPackage, screenIndex), SCREEN).map(({ item }) => item[ITEM_ID]),
  );

describe('insertItems', () => {
  const added: Item = { kind: 'Opaque', props: text('new') };

  it.each<[string, ItemPlace, JsonObject[]]>([
    ['behind everything', place('', 0), [text('new'), ...race]],
    ['in between', place('', 3), [...race.slice(0, 3), text('new'), ...race.slice(3)]],
    ['in front', place('', 4), [...race, text('new')]],
    [
      'in a nested container',
      place('1.2', 1),
      [
        text('a'),
        layer('layer', text('b'), odd('c'), group('group', text('d'), text('new'), text('e'))),
        button,
        odd('f'),
      ],
    ],
  ])('puts items %s, and exports the rest as it was', (_, to, expected) => {
    expectExport(insertItems(open(), to, [added]), expected);
  });

  it('keeps the order of several items, and fills an empty screen and an empty container', () => {
    const before = open();
    const two: Item[] = [added, { kind: 'Opaque', props: text('newer') }];
    expect(names(itemsOf(insertItems(before, place('', 1), two)))).toEqual([
      'a',
      'new',
      'newer',
      'layer',
      'button',
      'f',
    ]);
    expect(names(itemsOf(insertItems(before, place('', 0, 2), two), 2))).toEqual(['new', 'newer']);
    const filled = insertItems(before, place('1', 0, 1), two);
    expect(names(childItems(at(filled, '1', 1)))).toEqual(['new', 'newer']);
  });

  it('makes new items of what it is given, at every level, and leaves the originals', () => {
    const before = open();
    const ids = idsOf(before);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain(undefined);
    const after = insertItems(before, place('', 0), [at(before, '1')]);
    const all = idsOf(after);
    expect(all).toHaveLength(ids.length + 6);
    expect(new Set(all).size).toBe(all.length);
    expect(all.slice(6)).toEqual(ids);
    expect(exported(after)).not.toContain('itemId');
  });
});

describe('removeItems', () => {
  it('removes items at several levels, a container with what it holds', () => {
    const after = removeItems(open(), FILE, 0, ['3', '1.2', '1.2.0', '1.0']);
    expectExport(after, [text('a'), layer('layer', odd('c')), button]);
  });

  it('leaves an emptied container and an emptied screen', () => {
    const after = removeItems(open(), FILE, 0, ['1.2.0', '1.2.1']);
    expect(childItems(at(after, '1.2'))).toEqual([]);
    expectExport(removeItems(open(), FILE, 0, ['0', '1', '2', '3']), []);
  });
});

describe('moveItems', () => {
  it.each<[string, string[], ItemPlace, string[]]>([
    ['later in the same list', ['0'], place('', 3), ['layer', 'button', 'a', 'f']],
    ['earlier in the same list', ['3'], place('', 1), ['a', 'f', 'layer', 'button']],
    ['to the front', ['0'], place('', 4), ['layer', 'button', 'f', 'a']],
    [
      'several of them, chosen in any order',
      ['3', '0'],
      place('', 2),
      ['layer', 'a', 'f', 'button'],
    ],
    ['around one that stays', ['0', '2'], place('', 4), ['layer', 'f', 'a', 'button']],
  ])('moves items %s', (_, paths, to, expected) => {
    expect(names(itemsOf(move(open(), paths, to)))).toEqual(expected);
  });

  it('moves items into, out of and between containers in file order', () => {
    expectExport(move(open(), ['3', '0', '1.0'], place('1.2', 1)), [
      layer(
        'layer',
        odd('c'),
        group('group', text('d'), text('a'), text('b'), odd('f'), text('e')),
      ),
      button,
    ]);
    expectExport(move(open(), ['1.2.1', '1.1'], place('', 0)), [
      odd('c'),
      text('e'),
      text('a'),
      layer('layer', text('b'), group('group', text('d'))),
      button,
      odd('f'),
    ]);
  });

  it('moves items to another screen, one without a list of items included', () => {
    expectExport(
      move(open(), ['1.2', '3'], place('1', 0, 1)),
      [text('a'), layer('layer', text('b'), odd('c')), button],
      [text('g'), layer('empty', group('group', text('d'), text('e')), odd('f'))],
    );
    expect(names(itemsOf(move(open(), ['0'], place('', 0, 2)), 2))).toEqual(['a']);
  });

  it('keeps an item that is in another moved one inside it', () => {
    expect(exported(move(open(), ['1', '1.0', '1.2.1'], place('', 0)))).toBe(
      exported(move(open(), ['1'], place('', 0))),
    );
  });

  it('keeps every object it does not change, the moved items themselves included', () => {
    const before = open();
    const after = move(before, ['1.2'], place('', 0));
    expect(at(after, '0')).toBe(at(before, '1.2'));
    expect(at(after, '1')).toBe(at(before, '0'));
    expect(at(after, '2')).not.toBe(at(before, '1'));
    expect(at(after, '2')[ITEM_ID]).toBe(at(before, '1')[ITEM_ID]);
    expect(at(after, '2.1')).toBe(at(before, '1.1'));
    expect(at(after, '3')).toBe(at(before, '2'));
    expect(at(after, '4')).toBe(at(before, '3'));
    expect(Reflect.get(at(after, '4').props, INVALID_VALUES)).toHaveLength(1);
    expect(after.main.dashboard.Screens?.[1]).toBe(before.main.dashboard.Screens?.[1]);
    expect(after.main.dashboard.Images).toBe(before.main.dashboard.Images);
    expect(after.widgets).toBe(before.widgets);
    // Another container on the way is not touched.
    const inside = move(before, ['0'], place('', 4));
    expect(at(inside, '0')).toBe(at(before, '1'));
  });

  it('returns the same package when nothing changes', () => {
    const before = open();
    expect(move(before, ['1'], place('', 1))).toBe(before);
    expect(move(before, ['1'], place('', 2))).toBe(before);
    expect(move(before, ['1.0', '1.1'], place('1', 0))).toBe(before);
    expect(move(before, [], place('', 0))).toBe(before);
    expect(move(before, [], place('', 0, 1))).toBe(before);
    expect(insertItems(before, place('', 0), [])).toBe(before);
    expect(removeItems(before, FILE, 0, [])).toBe(before);
  });

  it('refuses to put a container into itself or into what it holds', () => {
    const before = open();
    expect(() => move(before, ['1'], place('1', 0))).toThrow('into itself');
    expect(() => move(before, ['0', '1'], place('1.2', 0))).toThrow('into itself');
    // The same path on another screen is another container.
    expect(names(childItems(at(move(before, ['1'], place('1', 0, 1)), '1', 1)))).toEqual(['layer']);
    expect(isInside('1.2', '1')).toBe(true);
    expect(isInside('12', '1')).toBe(false);
  });

  it('rejects a place the dashboard does not have', () => {
    const before = open();
    for (const to of [
      place('', 5),
      place('', -1),
      place('', 0.5),
      place('0', 0),
      place('2', 0),
      place('9', 0),
      place('', 0, 9),
      { ...place('', 0), fileName: 'Nope.djson' },
    ]) {
      expect(() => insertItems(before, to, [at(before, '0')])).toThrow();
      expect(() => move(before, ['0'], to)).toThrow();
    }
    expect(() => removeItems(before, FILE, 0, ['9'])).toThrow();
    expect(() => move(before, ['0.0'], place('', 0))).toThrow();
    expect(() => moveItems(before, 'Nope.djson', 0, ['0'], place('', 0))).toThrow();
  });
});

describe('new containers', () => {
  it('wraps items that stay the same, and gives them back', () => {
    const before = open();
    const box = { left: 1, top: 2, width: 30, height: 40 };
    const wrapper = insertItems(before, place('', 4), [newGroupItem('Group 1', box)]);
    const wrapped = move(wrapper, ['0', '3'], place('4', 0));
    expect(names(itemsOf(wrapped))).toEqual(['layer', 'button', 'Group 1']);
    expect(childItems(at(wrapped, '2'))).toEqual([at(before, '0'), at(before, '3')]);
    const unwrapped = removeItems(move(wrapped, ['2.0', '2.1'], place('', 3)), FILE, 0, ['2']);
    expect(itemsOf(unwrapped)).toEqual([1, 2, 0, 3].map((index) => at(before, String(index))));
  });

  it('has the keys SimHub writes, in its order, and reads back without a warning', () => {
    const box = { left: 1, top: 2, width: 30, height: 40 };
    const added = insertItems(open([], []), place('', 0), [
      newLayer('Layer 1'),
      newGroupItem('Group 1', box),
    ]);
    const json = exported(added);
    expect(json).toContain(
      `{"$type":"${T('Layer')}","Group":false,"Repetitions":0,"Childrens":[],"Visible":true,` +
        '"BlinkPhasisInverted":false,"Name":"Layer 1","RenderingSkip":0,"MinimumRefreshIntervalMS":0}',
    );
    expect(json).toContain(
      `{"$type":"${T('GroupItem')}","ChildsPositioning":0,"ChildsPositioningAlignment":0,` +
        '"GroupPadding":{},"ChildsMargin":{},"ChildAlignmentHorizontal":0,"ChildAlignmentVertical":0,' +
        '"Childrens":[],"BackgroundColor":"#00FFFFFF","Height":40,"Left":1,"Top":2,"Visible":true,' +
        '"BlinkPhasisInverted":false,"Width":30,"Name":"Group 1","RenderingSkip":0,"MinimumRefreshIntervalMS":0}',
    );
    const read = readDashboardFolder(
      writeDashboardFolder(added).map(({ path, bytes }) => ({ path: `Test/${path}`, bytes })),
    );
    if (!read.ok) throw new Error(read.error.message);
    const parsed = parseDashboardFiles(read.files);
    if (!parsed.ok) throw new Error(parsed.error.message);
    expect(itemsOf(parsed.dashboardPackage).map(({ kind }) => kind)).toEqual([
      'Layer',
      'GroupItem',
    ]);
    // The one warning is about the test's own screen.
    expect(parsed.warnings).toHaveLength(1);
    expect(parsed.warnings[0]).toContain('InGameScreen');
  });
});
