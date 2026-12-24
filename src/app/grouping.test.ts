import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { childItems, itemsWithPaths, SCREEN } from '../model/containers';
import { ITEM_ID, type DashboardPackage, type Item, type JsonObject } from '../model/dashboard';
import { readDashboardFolder } from '../model/dashboard-files';
import { parseDashboardFiles } from '../model/parse-package';
import { boxCorners } from '../renderer/geometry';
import { outlinesAndExtents } from '../renderer/item-outlines';
import { grouped, ungrouped, whyNotUngroupable, type ShownItems } from './grouping';

const base = { width: 800, height: 480 };
const screen = { fileName: 'Test.djson', screenIndex: 0 };
const T = (name: string) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;

const rect = (Name: string, box: number[], props: JsonObject = {}): JsonObject => {
  const [Left = 0, Top = 0, Width = 0, Height = 0] = box;
  return { $type: T('RectangleItem'), Name, Visible: true, Left, Top, Width, Height, ...props };
};
const group = (Name: string, box: number[], props: JsonObject, ...Childrens: JsonObject[]) => ({
  ...rect(Name, box, props),
  $type: T('GroupItem'),
  Childrens,
});
const layer = (Name: string, props: JsonObject, ...Childrens: JsonObject[]) => ({
  $type: T('Layer'),
  Name,
  Visible: true,
  ...props,
  Childrens,
});
const formula = (key: string): JsonObject => ({
  Bindings: { [key]: { Mode: 2, Formula: { Expression: '1' } } },
});

function open(items: JsonObject[]): DashboardPackage {
  const json = { BaseWidth: 800, BaseHeight: 480, Screens: [{ Items: items }] };
  const read = readDashboardFolder([
    { path: 'Test/Test.djson', bytes: strToU8(JSON.stringify(json)) },
  ]);
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.dashboardPackage;
}

const itemsOf = (dashboardPackage: DashboardPackage): Item[] =>
  dashboardPackage.main.dashboard.Screens?.[0]?.Items ?? [];

function shown(dashboardPackage: DashboardPackage): ShownItems {
  const written = dashboardPackage.main.dashboard.Screens?.[0];
  if (written === undefined) throw new Error('No screen');
  return {
    screen,
    base,
    current: true,
    items: itemsOf(dashboardPackage),
    ...outlinesAndExtents(base, written, {
      images: new Map(),
      widgets: new Map(),
      widgetScreens: new Map(),
      layerCopies: new Map(),
    }),
  };
}

/** Where every item that is not a container is drawn, by its name and copy. */
function places(dashboardPackage: DashboardPackage) {
  const { items, outlines } = shown(dashboardPackage);
  const all = new Map(itemsWithPaths(items, SCREEN).map(({ item, path }) => [path, item]));
  return outlines
    .flatMap(({ path, box, matrix }) => {
      const item = all.get(path);
      if (item === undefined || item.kind === 'Layer' || item.kind === 'GroupItem') return [];
      const corners = boxCorners(box, matrix).map(({ x, y }) => `${x.toFixed(4)},${y.toFixed(4)}`);
      return [`${JSON.stringify(item.props['Name'])} ${corners.join(' ')}`];
    })
    .sort();
}

const names = (items: readonly Item[]) => items.map((item) => item.props['Name']);

function itemIn(items: readonly Item[], index: number): Item {
  const item = items[index];
  if (item === undefined) throw new Error(`There is no item ${String(index)}`);
  return item;
}

function wrap(before: DashboardPackage, kind: 'GroupItem' | 'Layer', ...paths: string[]) {
  const { added, notice } = grouped(before, kind, shown(before), paths);
  if (added === null) throw new Error('Nothing was added');
  return { after: added.dashboardPackage, paths: added.paths, notice };
}

function unwrap(before: DashboardPackage, ...paths: string[]) {
  const { added, notice } = ungrouped(before, shown(before), paths);
  if (added === null) throw new Error('Nothing was freed');
  return { after: added.dashboardPackage, paths: added.paths, notice };
}

const nested = [
  rect('back', [10, 10, 50, 50]),
  group(
    'turned',
    [300, 100, 300, 250],
    { Rotation: 30, GroupPadding: { PaddingLeft: 20, PaddingTop: 10 } },
    rect('a', [20, 30, 100, 40], { Rotation: 20 }),
    layer(
      'copies',
      { Repetitions: 2, RepeatLeftOffset: 15, RepeatTopOffset: 45 },
      rect('b', [40, 80, 60, 30], { Rotation: -15 }),
    ),
    group('inner', [150, 100, 90, 70], { Rotation: 45 }, rect('c', [5, 5, 30, 20])),
  ),
  rect('tilted', [100, 300, 120, 30], { Rotation: 33 }),
  rect('front', [500, 400, 40, 40]),
];

describe('wrapping and ungrouping', () => {
  const cases: [string, string[]][] = [
    ['items on the screen, one rotated', ['0', '2']],
    ['a rotated group with others', ['3', '1']],
    ['items of a rotated group with padding, a layer among them', ['1.0', '1.1']],
    ['a layer in a group', ['1.1']],
    ['a group in a group', ['1.2']],
    ['an item of a nested group', ['1.2.0']],
  ];

  for (const kind of ['GroupItem', 'Layer'] as const) {
    it.each(cases)(`as a ${kind}, gives back the same positions for %s`, (_, paths) => {
      const before = open(nested);
      const wrapped = wrap(before, kind, ...paths);
      expect(wrapped.notice).toBeNull();
      expect(places(wrapped.after)).toEqual(places(before));
      const freed = unwrap(wrapped.after, ...wrapped.paths);
      expect(freed.notice).toBeNull();
      expect(places(freed.after)).toEqual(places(before));
      const ids = (items: readonly Item[]) =>
        itemsWithPaths(items, SCREEN).map(({ item }) => item[ITEM_ID]);
      expect(ids(itemsOf(freed.after)).sort()).toEqual(ids(itemsOf(before)).sort());
    });
  }

  it.each([['1'], ['1.1'], ['1.2']])(
    'ungroups the container at %s of the nested items without moving them',
    (path) => {
      const before = open(nested);
      const { after } = unwrap(before, path);
      // The copies of a layer are drawn by it alone, so only the originals stay.
      const originals = places(before).filter((place) => places(after).includes(place));
      expect(places(after)).toEqual(originals);
      expect(places(after).length).toBe(places(before).length - (path === '1.1' ? 2 : 0));
    },
  );

  it('puts the container where the frontmost item was, the items in their order', () => {
    const before = open(nested);
    const { after, paths } = wrap(before, 'GroupItem', '2', '0');
    expect(names(itemsOf(after))).toEqual(['turned', 'Group', 'front']);
    expect(paths).toEqual(['1']);
    expect(names(childItems(itemIn(itemsOf(after), 1)))).toEqual(['back', 'tilted']);
    const freed = unwrap(after, '1');
    expect(names(itemsOf(freed.after))).toEqual(['turned', 'back', 'tilted', 'front']);
    expect(freed.paths).toEqual(['1', '2']);
  });

  it('boxes a rotated item whole, in whole pixels', () => {
    // 100 x 40 turned 90 degrees about (60, 40) reaches from (40, -10) to (80, 90).
    const before = open([rect('r', [10, 20, 100, 40], { Rotation: 90 })]);
    const { after } = wrap(before, 'GroupItem', '0');
    expect(itemsOf(after)[0]?.props).toMatchObject({ Left: 40, Top: -10, Width: 40, Height: 100 });
    // 100 x 40 at 45 degrees about (60, 40) reaches 49.5 to each side.
    const slanted = wrap(open([rect('r', [10, 20, 100, 40], { Rotation: 45 })]), 'GroupItem', '0');
    expect(itemsOf(slanted.after)[0]?.props).toMatchObject({
      Left: 10,
      Top: -10,
      Width: 100,
      Height: 100,
    });
  });

  it('boxes every copy of a repeated layer', () => {
    const before = open([
      layer('l', { Repetitions: 2, RepeatTopOffset: 50 }, rect('r', [0, 0, 10, 10])),
    ]);
    const { after } = wrap(before, 'GroupItem', '0');
    expect(itemsOf(after)[0]?.props).toMatchObject({ Left: 0, Top: 0, Width: 10, Height: 110 });
  });

  it('adds an empty group in the middle and an empty layer in front, under free names', () => {
    const before = open([rect('Group', [0, 0, 10, 10])]);
    const one = wrap(before, 'GroupItem');
    expect(one.paths).toEqual(['1']);
    expect(itemsOf(one.after)[1]?.props).toMatchObject({
      Name: 'Group 2',
      Left: 300,
      Top: 190,
      Width: 200,
      Height: 100,
    });
    const two = wrap(one.after, 'Layer');
    expect(names(itemsOf(two.after))).toEqual(['Group', 'Group 2', 'Layer']);
    expect(childItems(itemIn(itemsOf(two.after), 2))).toEqual([]);
  });

  it('names a formula that sets a place it has to rewrite', () => {
    const before = open([
      rect('a', [100, 100, 20, 20], formula('Left')),
      rect('b', [40, 40, 20, 20]),
    ]);
    const { notice } = wrap(before, 'GroupItem', '0', '1');
    expect(notice).toBe('A formula sets Left of “a”, so it may not be where it was.');
  });

  it('says that a group lining up its items moves them', () => {
    const before = open([
      group(
        'stack',
        [0, 0, 100, 100],
        { ChildsPositioning: 1 },
        rect('a', [0, 0, 20, 20]),
        rect('b', [0, 0, 20, 20]),
      ),
    ]);
    expect(wrap(before, 'Layer', '0.0').notice).toBe(
      'The group “stack” lines up its items, so they may not be where they were.',
    );
  });

  it('gives the items of a lining group the places they are drawn at', () => {
    const before = open([
      group(
        'stack',
        [100, 100, 100, 100],
        { ChildsPositioning: 1, ChildAlignmentHorizontal: 4 },
        rect('a', [7, 7, 20, 20]),
        rect('b', [7, 7, 20, 30]),
      ),
    ]);
    const { after, notice } = unwrap(before, '0');
    expect(notice).toBeNull();
    expect(itemsOf(after).map((item) => item.props)).toMatchObject([
      { Left: 100, Top: 100, Width: 100, Height: 20 },
      { Left: 100, Top: 120, Width: 100, Height: 30 },
    ]);
  });

  it('keeps places when the parent placed or turned the container', () => {
    const before = open([
      group(
        'stack',
        [0, 0, 200, 200],
        { ChildsPositioning: 2, ChildsPositioningAlignment: 1 },
        group('g', [0, 0, 50, 50], { Rotation: 90 }, rect('a', [0, 0, 20, 10])),
      ),
    ]);
    const freed = unwrap(before, '0.0');
    expect(freed.notice).toBe(
      'The group “stack” lines up its items, so they may not be where they were.',
    );
    expect(childItems(itemIn(itemsOf(freed.after), 0))[0]?.props).toMatchObject({
      Left: 110,
      Top: 5,
      Rotation: 90,
    });
  });

  it.each<[string, JsonObject, string]>([
    ['hidden', { Visible: false }, 'being hidden'],
    ['faded', { Opacity: 50 }, 'opacity'],
    ['blinking', { BlinkEnabled: true }, 'blinking'],
    ['filled', { BackgroundColor: '#FF000000' }, 'background'],
    ['bordered', { BorderStyle: { BorderColor: '#FFFFFFFF', BorderTop: 1 } }, 'border'],
    ['bound', formula('Opacity'), 'formulas'],
    [
      'bound border',
      { BorderStyle: { Bindings: { BorderColor: { Mode: 2, Formula: { Expression: '1' } } } } },
      'formulas',
    ],
    ['small', { Width: 15 }, 'cutting off of what stuck out'],
  ])('says what goes with a %s group', (_, props, what) => {
    const before = open([group('g', [0, 0, 100, 100], props, rect('a', [10, 10, 20, 20]))]);
    expect(unwrap(before, '0').notice).toBe(
      `“g” is gone, and with it its ${what}: the screen may look different.`,
    );
  });

  it('says that extra copies go with a repeated layer', () => {
    const before = open([layer('l', { Repetitions: 1 }, rect('a', [0, 0, 20, 20]))]);
    expect(unwrap(before, '0').notice).toBe(
      '“l” is gone, and with it its extra copies: the screen may look different.',
    );
  });

  it('says nothing about settings that show nothing', () => {
    const before = open([
      group(
        'g',
        [0, 0, 100, 100],
        { Opacity: 100, BorderStyle: { BorderTop: 2, BorderColor: '#00FFFFFF' } },
        rect('a', [10, 10, 20, 20]),
      ),
      group('empty', [0, 0, 100, 100], { Opacity: 10, Visible: false }),
    ]);
    expect(unwrap(before, '0', '1').notice).toBeNull();
  });

  it('leaves locked items behind, and keeps locked containers', () => {
    const before = open([
      rect('held', [0, 0, 20, 20], { IsFreezed: true }),
      rect('free', [50, 50, 20, 20]),
      group('holds', [0, 0, 100, 100], {}, rect('a', [0, 0, 20, 20], { IsFreezed: true })),
    ]);
    const wrapped = wrap(before, 'Layer', '0', '1');
    expect(wrapped.notice).toBe('Locked items cannot be moved out of their container.');
    expect(names(itemsOf(wrapped.after))).toEqual(['held', 'Layer', 'holds']);
    expect(grouped(before, 'Layer', shown(before), ['0']).added).toBeNull();
    expect(ungrouped(before, shown(before), ['2']).added).toBeNull();
    expect(whyNotUngroupable(itemsOf(before), '2')).toBe('locked');
  });

  it('keeps buttons and unsupported items, and frees the rest of the selection', () => {
    const before = open([
      { ...group('button', [0, 0, 50, 50], {}), $type: T('ButtonItem') },
      { $type: T('ChartItem'), Name: 'chart', Childrens: [] },
      layer('l', {}, rect('a', [0, 0, 20, 20])),
    ]);
    const { after, notice } = unwrap(before, '0', '1', '2');
    expect(names(itemsOf(after))).toEqual(['button', 'chart', 'a']);
    expect(notice).toBe(
      'Buttons cannot be ungrouped. Items of an unsupported type cannot be ungrouped.',
    );
  });
});
