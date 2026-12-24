import { describe, expect, it } from 'vitest';
import { childItems, childPath, itemAtPath } from '../model/containers';
import type { DashboardPackage, Item, JsonObject, Screen } from '../model/dashboard';
import { updateItem } from '../model/edit-dashboard';
import { insertItems, moveItems } from '../model/edit-structure';
import { newGroupItem } from '../model/new-containers';
import { parseDjson } from '../model/parse-djson';
import { IDENTITY, multiply } from './geometry';
import { itemOutlines, outlineCorners, type OutlineAssets } from './item-outlines';
import { groupContents } from './item-placement';
import { contentsMatrix, keptPlaces, type KeptPlace } from './kept-places';

const FILE = 'Test.djson';
const base = { width: 800, height: 600 };
const assets: OutlineAssets = {
  images: new Map(),
  widgets: new Map(),
  widgetScreens: new Map(),
  layerCopies: new Map(),
};

type BoxValues = [left: number, top: number, width: number, height: number];

const item = (kind: string, props: JsonObject): JsonObject => ({
  $type: `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${kind}, SimHub.Plugins`,
  Visible: true,
  ...props,
});
const boxed = (
  kind: string,
  [Left, Top, Width, Height]: BoxValues,
  props: JsonObject,
): JsonObject => item(kind, { Left, Top, Width, Height, ...props });
const rect = (box: BoxValues, props: JsonObject = {}) => boxed('RectangleItem', box, props);
const group = (box: BoxValues, props: JsonObject, ...Childrens: JsonObject[]) =>
  boxed('GroupItem', box, { ...props, Childrens });
const layer = (props: JsonObject, ...Childrens: JsonObject[]) =>
  item('Layer', { ...props, Childrens });
const formulas = (...keys: string[]): JsonObject => ({
  Bindings: Object.fromEntries(
    keys.map((key) => [key, { Mode: 2, Formula: { Expression: '100' } }]),
  ),
});

function open(...items: JsonObject[]): DashboardPackage {
  const json = JSON.stringify({ Screens: [{ Items: items }, { Items: [] }] });
  const parsed = parseDjson(new TextEncoder().encode(json), FILE);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return {
    folderName: 'Test',
    main: { fileName: FILE, dashboard: parsed.value, metadata: null, images: null },
    widgets: [],
    fonts: [],
    otherFiles: [],
  };
}

const screenOf = ({ main }: DashboardPackage, index = 0): Screen => {
  const screen = main.dashboard.Screens?.[index];
  if (screen === undefined) throw new Error('The test names a screen that is not there');
  return screen;
};
const outlinesOf = (screen: Screen) => itemOutlines(base, screen, assets);
const propsAt = (dashboardPackage: DashboardPackage, path: string, screenIndex = 0) => {
  const found = itemAtPath(screenOf(dashboardPackage, screenIndex).Items ?? [], path);
  if (found === undefined) throw new Error(`The test names an item that is not there: ${path}`);
  return found.props;
};

/** Where the drawing puts the corners of the item and its copies. */
const cornersAt = (dashboardPackage: DashboardPackage, path: string, screenIndex = 0) =>
  outlinesOf(screenOf(dashboardPackage, screenIndex))
    .filter((outline) => outline.path === path)
    .map((outline) => outlineCorners(outline).flatMap(({ x, y }) => [x, y]));

function expectSamePlace(actual: number[][], expected: number[][]) {
  expect(expected.length).toBeGreaterThan(0);
  expect(actual).toHaveLength(expected.length);
  for (const [i, corners] of expected.entries()) {
    for (const [j, value] of corners.entries()) expect(actual[i]?.[j]).toBeCloseTo(value, 3);
  }
}

/** The move as an edit: the kept places written, then the items moved to the end of the container. */
function movedTo(
  before: DashboardPackage,
  paths: string[],
  container: string,
  seen: Screen = screenOf(before),
): { after: DashboardPackage; kept: KeptPlace[] } {
  const items = screenOf(before).Items ?? [];
  const outlines = outlinesOf(seen);
  const to = contentsMatrix(outlines, items, container);
  if (to === null) throw new Error('The test names a container that is not drawn');
  const kept = keptPlaces(outlines, items, paths, to);
  const placed = kept.reduce(
    (edited, { path, item: next }) => updateItem(edited, FILE, 0, path, () => next),
    before,
  );
  const holder = container === '' ? undefined : itemAtPath(items, container);
  const siblings = holder === undefined ? items : childItems(holder);
  const place = { fileName: FILE, screenIndex: 0, container, index: siblings.length };
  return { after: moveItems(placed, FILE, 0, paths, place), kept };
}

describe('keptPlaces', () => {
  it('gives a position and a rotation relative to a group turned by a quarter', () => {
    // The group's centre is (200, 150), so its contents start at the dashboard's (250, 50) and run
    // down from there. The item's centre (130, 70) is 20 down and 120 left of that.
    const before = open(rect([110, 60, 40, 20]), group([100, 100, 200, 100], { Rotation: 90 }));
    const { after, kept } = movedTo(before, ['0'], '1');
    expect(kept[0]?.item.props).toMatchObject({ Left: 0, Top: 110, Rotation: -90 });
    expectSamePlace(cornersAt(after, '0.0'), cornersAt(before, '0'));
  });

  const TURNED = { Rotation: 33 };
  const target: [string, JsonObject, string][] = [
    ['a group', group([100, 50, 300, 200], {}), '1'],
    ['a rotated group', group([100, 50, 300, 200], TURNED), '1'],
    ['a layer', layer({ Rotation: 45 }), '1'],
    [
      'a group with padding that leaves its items where they are',
      group([100, 50, 300, 200], { GroupPadding: { PaddingLeft: 30, PaddingTop: 7 } }),
      '1',
    ],
    [
      'a rotated group in a layer in a rotated group',
      group([100, 50, 300, 200], TURNED, layer({}, group([20, 30, 100, 80], { Rotation: -110 }))),
      '1.0.0',
    ],
    [
      'a layer in a rotated group that lines up its other items',
      group(
        [100, 50, 300, 200],
        { ...TURNED, ChildsPositioning: 1, GroupPadding: { PaddingTop: 9 } },
        rect([0, 0, 20, 20]),
        layer({}),
      ),
      '1.1',
    ],
  ];

  it.each(target)('keeps an item in place into %s and out of it again', (_, holder, container) => {
    for (const Rotation of [0, 20, 175]) {
      const before = open(rect([110, 60, 40, 20], { Rotation }), holder);
      const { after } = movedTo(before, ['0'], container);
      const inside = container.replace(/^1/, '0');
      const holding = itemAtPath(screenOf(after).Items ?? [], inside);
      const path = childPath(inside, (holding === undefined ? 0 : childItems(holding).length) - 1);
      expectSamePlace(cornersAt(after, path), cornersAt(before, '0'));
      const back = movedTo(after, [path], '').after;
      expect(propsAt(back, '1')).toEqual(propsAt(before, '0'));
    }
  });

  it('writes nothing when the containers have the same origin', () => {
    const before = open(rect([110, 60, 40, 20]), layer({}));
    const { kept } = movedTo(before, ['0'], '1');
    expect(kept[0]?.item).toBe(itemAtPath(screenOf(before).Items ?? [], '0'));
  });

  it('keeps the place on another screen, and in a group that is not there yet', () => {
    const before = open(group([100, 50, 300, 200], TURNED, rect([10, 20, 30, 40])));
    const outlines = outlinesOf(screenOf(before));
    const items = screenOf(before).Items ?? [];
    const [copy] = keptPlaces(outlines, items, ['0.0'], IDENTITY);
    if (copy === undefined) throw new Error('Expected a place');
    const place = { fileName: FILE, screenIndex: 1, container: '', index: 0 };
    const pasted = insertItems(before, place, [copy.item]);
    expectSamePlace(cornersAt(pasted, '0', 1), cornersAt(before, '0.0'));

    const box = { left: 5, top: 6, width: 90, height: 90 };
    const parent = contentsMatrix(outlines, items, '0');
    if (parent === null) throw new Error('Expected a drawn group');
    const [wrapped] = keptPlaces(outlines, items, ['0.0'], multiply(parent, groupContents(box)));
    expect(wrapped?.item.props).toMatchObject({ Left: 5, Top: 14 });
    const inGroup = { fileName: FILE, screenIndex: 0, container: '0', index: 1 };
    const withGroup = insertItems(before, inGroup, [newGroupItem('Group 1', box)]);
    const written = updateItem(withGroup, FILE, 0, '0.0', (own) => wrapped?.item ?? own);
    const after = moveItems(written, FILE, 0, ['0.0'], { ...inGroup, container: '0.1', index: 0 });
    expectSamePlace(cornersAt(after, '0.0.0'), cornersAt(before, '0.0'));
  });

  it('moves what is in a layer, its copies included', () => {
    const before = open(
      group([100, 50, 300, 200], TURNED),
      layer(
        { Repetitions: 2, RepeatLeftOffset: 25 },
        rect([110, 60, 40, 20], { Rotation: 5 }),
        layer({}, group([0, 0, 50, 50], {}, rect([1, 2, 3, 4]))),
      ),
    );
    const { after, kept } = movedTo(before, ['1'], '0');
    for (const path of ['0', '1.0', '1.0.0']) {
      expectSamePlace(cornersAt(after, `0.0.${path}`), cornersAt(before, `1.${path}`));
    }
    // What is in a group moves with the group.
    expect(propsAt(after, '0.0.1.0.0')).toBe(propsAt(before, '1.1.0.0'));
    expect(kept).toHaveLength(1);
    const back = movedTo(after, ['0.0'], '').after;
    expect(propsAt(back, '1.0')).toEqual(propsAt(before, '1.0'));
    expect(propsAt(back, '1')).toMatchObject({ RepeatLeftOffset: 25, RepeatTopOffset: 30 });
  });

  it('keeps the place and size a group that lines up its items gave', () => {
    const stack = (props: JsonObject) =>
      open(
        group(
          [100, 50, 300, 200],
          { ...TURNED, GroupPadding: { PaddingLeft: 12, PaddingTop: 5 }, ...props },
          rect([0, 0, 40, 20]),
          rect([70, 80, 40, 20]),
        ),
      );
    const stacked = stack({ ChildsPositioning: 1 });
    const out = movedTo(stacked, ['0.1'], '').after;
    expectSamePlace(cornersAt(out, '1'), cornersAt(stacked, '0.1'));
    expect(propsAt(out, '1')).toMatchObject({ Width: 40, Height: 20 });

    const stretched = stack({ ChildsPositioning: 3 });
    const free = movedTo(stretched, ['0.1'], '').after;
    expectSamePlace(cornersAt(free, '1'), cornersAt(stretched, '0.1'));
    expect(propsAt(free, '1')).toMatchObject({ Width: 288, Height: 195 });
  });

  it('leaves a stack from where the stack put the item, whatever its formulas', () => {
    const before = open(
      group(
        [100, 50, 300, 200],
        { ChildsPositioning: 1 },
        rect([0, 0, 40, 20]),
        rect([70, 80, 40, 20], formulas('Top', 'Width')),
      ),
    );
    const { after, kept } = movedTo(before, ['0.1'], '');
    expectSamePlace(cornersAt(after, '1'), cornersAt(before, '0.1'));
    // The stack left the width to its formula, which goes on as before.
    expect(kept[0]?.formulas).toEqual([{ path: '0.1', key: 'Top' }]);
  });

  it('keeps the place in the rotation a formula gives the container now', () => {
    const before = open(
      rect([110, 60, 40, 20]),
      group([100, 50, 300, 200], { Rotation: 0, ...formulas('Rotation') }),
    );
    const live = screenOf(
      updateItem(before, FILE, 0, '1', (own) =>
        own.kind === 'GroupItem' ? { ...own, props: { ...own.props, Rotation: 100 } } : own,
      ),
    );
    const { kept } = movedTo(before, ['0'], '1', live);
    expect(kept[0]?.item.props).toMatchObject({ Rotation: -100 });
    expect(kept[0]?.formulas).toEqual([]);
  });

  it('leaves formulas alone and lists those that no longer fit, in a layer too', () => {
    const bound = rect([110, 60, 40, 20], formulas('Left', 'Rotation', 'Opacity'));
    const before = open(
      bound,
      layer({}, bound),
      group([100, 0, 300, 200], {}),
      group([100, 50, 300, 200], TURNED),
    );
    const straight = movedTo(before, ['0', '1'], '2');
    expect(straight.kept.map((kept) => kept.formulas)).toEqual([
      [{ path: '0', key: 'Left' }],
      [{ path: '1.0', key: 'Left' }],
    ]);
    // The written values still move along, for static mode.
    expect(propsAt(straight.after, '0.0')).toEqual({
      ...propsAt(before, '0'),
      Left: 10,
    });
    expect(propsAt(straight.after, '0.0')['Bindings']).toBe(propsAt(before, '0')['Bindings']);

    const turned = movedTo(before, ['0'], '3');
    expect(turned.kept[0]?.formulas.map(({ key }) => key)).toEqual(['Left', 'Rotation']);
    // A container at the same place changes nothing for a formula.
    expect(movedTo(before, ['1.0'], '').kept[0]?.formulas).toEqual([]);
  });

  it('starts from the written value, not from the one a formula gives now', () => {
    const before = open(rect([110, 60, 40, 20], formulas('Left')), group([100, 50, 300, 200], {}));
    const live = screenOf(
      updateItem(before, FILE, 0, '0', (own) =>
        own.kind === 'RectangleItem' ? { ...own, props: { ...own.props, Left: 500 } } : own,
      ),
    );
    const { kept } = movedTo(before, ['0'], '1', live);
    expect(kept[0]?.item.props).toMatchObject({ Left: 10, Top: 10 });
  });

  it('places an item of an unknown type, every other key and their order as they were', () => {
    const chart = boxed('ChartItem', [110, 60, 40, 20], { Zeta: [1], ...formulas('Top') });
    const before = open(chart, group([100, 50, 300, 200], TURNED));
    const { after, kept } = movedTo(before, ['0'], '1');
    expect(kept[0]?.formulas).toEqual([{ path: '0', key: 'Top' }]);
    expect(Object.keys(propsAt(after, '0.0'))).toEqual([...Object.keys(chart), 'Rotation']);
    expect(propsAt(after, '0.0')['Bindings']).toEqual(chart['Bindings']);
    expectSamePlace(cornersAt(after, '0.0'), cornersAt(before, '0'));
  });

  it('leaves an item without a box as it is, and has no place for a group without one', () => {
    const before = open(item('TextItem', { Left: 5 }), item('GroupItem', { Childrens: [] }));
    const items: Item[] = screenOf(before).Items ?? [];
    const outlines = outlinesOf(screenOf(before));
    const away = { ...IDENTITY, e: 100 };
    expect(keptPlaces(outlines, items, ['0'], away)[0]?.item).toBe(items[0]);
    expect(contentsMatrix(outlines, items, '1')).toBeNull();
    expect(() => keptPlaces(outlines, items, ['7'], away)).toThrow();
  });
});
