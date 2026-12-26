// Editing items that are slanted, or in a slanted group: docs/decisions/0037-blur-and-skew.md.
import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { itemAtPath } from '../model/containers';
import type { DashboardPackage, Item, JsonObject } from '../model/dashboard';
import { duplicateItems } from '../model/copy-items';
import { serializeDjson } from '../model/export-djson';
import { parseDjson } from '../model/parse-djson';
import { planResize, resize, resizeItems, type Handle } from '../model/resize-items';
import { selectionToWidget } from '../model/selection-to-widget';
import { applyInverse, type Point } from '../renderer/geometry';
import { outlineCorners, outlinesAndExtents } from '../renderer/item-outlines';
import { drawnItem, frameMatrix, type Drawing } from './drawn-items';
import { grouped, ungrouped, type ShownItems } from './grouping';
import { arrowDistance, containerDistance, containerMatrix } from './move-direction';
import { SETTINGS } from './setting-table';
import { snapResize } from './snap-resize';
import { snapTargets } from './snap-targets';
import { widgetPlan } from './widget-plan';

const FILE = 'Test.djson';
const base = { width: 800, height: 480 };
const screen = { fileName: FILE, screenIndex: 0 };

const typed = (type: string, Name: string, box: number[], props: JsonObject): JsonObject => {
  const [Left = 0, Top = 0, Width = 0, Height = 0] = box;
  const $type = `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${type}, SimHub.Plugins`;
  return { $type, Name, Visible: true, Left, Top, Width, Height, ...props };
};
const rect = (Name: string, box: number[], props: JsonObject = {}) =>
  typed('RectangleItem', Name, box, props);
const group = (box: number[], props: JsonObject, ...Childrens: JsonObject[]) =>
  typed('GroupItem', 'group', box, { ...props, Childrens });

function open(...Items: JsonObject[]): DashboardPackage {
  const json = { BaseWidth: 800, BaseHeight: 480, Screens: [{ Items }] };
  const parsed = parseDjson(strToU8(JSON.stringify(json)), FILE);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return {
    folderName: 'Test',
    main: { fileName: FILE, dashboard: parsed.value, metadata: null, images: null },
    widgets: [],
    fonts: [],
    otherFiles: [],
  };
}

const itemsOf = ({ main }: DashboardPackage) => main.dashboard.Screens?.[0]?.Items ?? [];

function shown(dashboardPackage: DashboardPackage): ShownItems & Drawing {
  const written = dashboardPackage.main.dashboard.Screens?.[0] ?? {};
  const images = new Map<string, never>();
  const assets = {
    images,
    widgets: new Map<string, never>(),
    widgetScreens: new Map<string, never>(),
    layerCopies: new Map<string, never>(),
  };
  const drawn = outlinesAndExtents(base, written, assets);
  return {
    screen,
    base,
    current: true,
    items: itemsOf(dashboardPackage),
    images,
    guides: [],
    ...drawn,
  };
}

function cornersAt(dashboardPackage: DashboardPackage, path: string): Point[] {
  const outline = shown(dashboardPackage).outlines.find((each) => each.path === path);
  if (outline === undefined) throw new Error(`Nothing is drawn at ${path}`);
  return outlineCorners(outline);
}

/** The corners are within `off` pixels of where they are to be. */
function expectCorners(actual: readonly Point[], expected: readonly Point[], off = 1e-3) {
  const most = actual.map(({ x, y }, i) => {
    const to = expected[i] ?? { x: NaN, y: NaN };
    return Math.max(Math.abs(x - to.x), Math.abs(y - to.y));
  });
  expect(Math.max(...most)).toBeLessThanOrEqual(off);
}

const propsAt = (dashboardPackage: DashboardPackage, path: string) =>
  itemAtPath(itemsOf(dashboardPackage), path)?.props ?? {};

const HANDLES = {
  nw: { x: -1, y: -1 },
  e: { x: 1, y: 0 },
  se: { x: 1, y: 1 },
  s: { x: 0, y: 1 },
} as const satisfies Record<string, Handle>;

/** Drags a handle of the items by `movement` on the dashboard. */
function drag(
  before: DashboardPackage,
  paths: string[],
  handle: Handle,
  movement: Point,
  reach: number | null = null,
) {
  const drawing = shown(before);
  const plan = planResize(drawing.items, paths, (path) => drawnItem(drawing, path), true);
  const [first = ''] = paths;
  if (plan === null) throw new Error('No plan');
  const matrix = frameMatrix(drawing, plan);
  const local = applyInverse({ ...matrix, e: 0, f: 0 }, movement);
  const modifiers = { keepRatio: false, fromCentre: false };
  const snap = {
    targets: snapTargets(drawing.outlines, base, paths, []),
    container: containerMatrix(drawing.outlines, drawing.items, first),
  };
  const { delta, lines } = snapResize(snap, plan, handle, local, modifiers, reach);
  const result = resize(plan, handle, delta, modifiers);
  return { after: resizeItems(before, FILE, 0, plan, result), lines };
}

const slanted = rect('it', [300, 200, 120, 80], { SkewAngleX: 30, SkewAngleY: 10, Rotation: 25 });

describe('resizing', () => {
  it.each([
    ['on the screen', open(slanted), '0'],
    ['steeply slanted', open(rect('it', [300, 200, 120, 80], { SkewAngleX: 50 })), '0'],
    [
      'in a turned, slanted group',
      open(
        group(
          [200, 100, 400, 300],
          { Rotation: 40, SkewAngleX: 20 },
          { ...slanted, Left: 90, Top: 80 },
        ),
      ),
      '0.0',
    ],
  ])(
    'keeps the opposite corner, and the dragged one follows the pointer: %s',
    (_, before, path) => {
      const old = cornersAt(before, path);
      const movement = { x: 31, y: 24 };
      const corners = cornersAt(drag(before, [path], HANDLES.se, movement).after, path);
      // Whole pixels, half a pixel off in each of the item's two directions.
      expectCorners(corners.slice(0, 1), old.slice(0, 1), 1.5);
      const [, , corner = { x: 0, y: 0 }] = old;
      const dragged = { x: corner.x + movement.x, y: corner.y + movement.y };
      expectCorners(corners.slice(2, 3), [dragged], 1.5);
    },
  );

  it('keeps the opposite side of several slanted items in place', () => {
    const before = open(slanted, rect('other', [500, 100, 60, 60], { SkewAngleY: -35 }));
    const { after } = drag(before, ['0', '1'], HANDLES.e, { x: 80, y: 0 });
    const left = (each: DashboardPackage) =>
      Math.min(...['0', '1'].flatMap((path) => cornersAt(each, path).map(({ x }) => x)));
    expect(Math.abs(left(after) - left(before))).toBeLessThan(1.5);
    expect(propsAt(after, '0')).toMatchObject({ SkewAngleX: 30, SkewAngleY: 10, Rotation: 25 });
    expect(cornersAt(after, '1')[1]?.x).toBeGreaterThan(600);
  });

  it('snaps the sides a skew leaves level, and not the slanted ones', () => {
    // The bottom, at 280, is dragged to 3 above that of the target; the right side is slanted.
    const target = rect('target', [600, 150, 100, 180]);
    const before = open(rect('it', [300, 200, 120, 80], { SkewAngleX: 30 }), target);
    const { after, lines } = drag(before, ['0'], HANDLES.se, { x: 0, y: 47 }, 6);
    expect(lines.map(({ axis, at }) => `${axis} ${String(at)}`)).toEqual(['y 330']);
    expect(cornersAt(after, '0')[2]?.y).toBeCloseTo(330);
  });
});

describe('snapping a side that a skew and rotation leave level together', () => {
  it('takes the slant of the direction it is dragged in into account', () => {
    // Skewed by 30° and turned back by it, the top and bottom are level, and a pixel of height is
    // cos 30° = 0.866 on screen: the bottom is at 240 + 0.866 × 40 = 274.6.
    const target = rect('target', [600, 150, 100, 180]);
    const it = rect('it', [300, 200, 120, 80], { SkewAngleY: 30, Rotation: -30 });
    const { after, lines } = drag(open(it, target), ['0'], HANDLES.s, { x: 0, y: 40 }, 25);
    expect(lines.map(({ axis, at }) => `${axis} ${String(at)}`)).toEqual(['y 330']);
    // The nearest whole height.
    expect(Math.abs((cornersAt(after, '0')[2]?.y ?? 0) - 330)).toBeLessThan(1);
  });
});

describe('moving in a slanted group', () => {
  const matrix = (props: JsonObject) => {
    const { outlines, items } = shown(
      open(group([0, 0, 100, 100], props, rect('it', [1, 1, 9, 9]))),
    );
    return containerMatrix(outlines, items, '0.0');
  };

  it('follows the pointer', () => {
    const { a, b, c, d } = matrix({ SkewAngleX: 30, Rotation: 15 });
    const { left, top } = containerDistance({ a, b, c, d, e: 0, f: 0 }, { x: 12, y: -7 });
    expect(a * left + c * top).toBeCloseTo(12);
    expect(b * left + d * top).toBeCloseTo(-7);
  });

  it('takes the direction that points closest to the arrow, also at a steep slant', () => {
    const steep = matrix({ SkewAngleX: 60 });
    expect(arrowDistance(steep, 'ArrowDown', 1)).toEqual({ left: 0, top: 1 });
    expect(arrowDistance(steep, 'ArrowRight', 1)).toEqual({ left: 1, top: 0 });
  });
});

describe('moving to another container', () => {
  it('keeps slanted items as they are in a new group and out of it again', () => {
    const before = open(rect('other', [100, 100, 50, 50]), slanted);
    const { added } = grouped(before, 'GroupItem', shown(before), ['0', '1']);
    if (added === null) throw new Error('No group');
    expectCorners(cornersAt(added.dashboardPackage, '0.1'), cornersAt(before, '1'));
    expect(propsAt(added.dashboardPackage, '0.1')).toMatchObject({ SkewAngleX: 30, Rotation: 25 });
    const freed = ungrouped(added.dashboardPackage, shown(added.dashboardPackage), ['0']).added;
    if (freed === null) throw new Error('Nothing is freed');
    expect(serializeDjson(freed.dashboardPackage.main.dashboard)).toBe(
      serializeDjson(before.main.dashboard),
    );
  });

  it.each([
    ['an upright item from a slanted group', { SkewAngleX: 25, SkewAngleY: 5 }, {}],
    ['an upright item from a slanted, turned group', { SkewAngleX: 25, Rotation: 50 }, {}],
    ['a turned item from a turned group', { Rotation: 50 }, { SkewAngleY: 15, Rotation: 10 }],
  ])('writes what the group did into the item: %s', (_, outer, inner) => {
    const before = open(group([200, 100, 300, 200], outer, rect('it', [40, 30, 100, 60], inner)));
    const { added, notice } = ungrouped(before, shown(before), ['0']);
    if (added === null) throw new Error('Nothing is freed');
    expectCorners(cornersAt(added.dashboardPackage, '0'), cornersAt(before, '0.0'));
    expect(notice).toBeNull();
  });

  it('says when an item cannot have the shape the group gave it, and keeps its centre', () => {
    const turned = rect('it', [40, 30, 100, 60], { Rotation: 45 });
    const before = open(group([200, 100, 300, 200], { SkewAngleX: 40 }, turned));
    const { added, notice } = ungrouped(before, shown(before), ['0']);
    if (added === null) throw new Error('Nothing is freed');
    expect(notice).toBe('A slanted group stretched “it”, so it looks a little different now.');
    const middle = ([a, , c]: Point[]) => [
      ((a?.x ?? 0) + (c?.x ?? 0)) / 2,
      ((a?.y ?? 0) + (c?.y ?? 0)) / 2,
    ];
    const [x = NaN, y = NaN] = middle(cornersAt(before, '0.0'));
    const [toX = NaN, toY = NaN] = middle(cornersAt(added.dashboardPackage, '0'));
    expect(toX).toBeCloseTo(x);
    expect(toY).toBeCloseTo(y);
  });

  it('keeps the copies of a layer in a slanted group in line', () => {
    const layer = {
      ...typed('Layer', 'layer', [], { Repetitions: 1, RepeatLeftOffset: 10, RepeatTopOffset: 60 }),
      Childrens: [rect('it', [40, 30, 50, 40])],
    };
    const before = open(group([200, 100, 300, 200], { SkewAngleX: 30 }, layer));
    const { added } = ungrouped(before, shown(before), ['0']);
    if (added === null) throw new Error('Nothing is freed');
    const places = (each: DashboardPackage, path: string) =>
      shown(each)
        .outlines.filter((outline) => outline.path === path)
        .flatMap(outlineCorners);
    const old = places(before, '0.0.0');
    expect(old).toHaveLength(8);
    expectCorners(places(added.dashboardPackage, '0.0'), old);
  });

  it('makes a group large enough for a blur', () => {
    const before = open(rect('it', [100, 100, 50, 50], { BlurRadius: 12 }));
    const { added } = grouped(before, 'GroupItem', shown(before), ['0']);
    if (added === null) throw new Error('No group');
    const box = { Left: 88, Top: 88, Width: 74, Height: 74 };
    expect(propsAt(added.dashboardPackage, '0')).toMatchObject(box);
  });
});

describe('what takes skew and blur along', () => {
  const both = rect('it', [100, 100, 50, 50], { BlurRadius: 12, SkewAngleX: 20, SkewAngleY: -5 });
  const effects = { BlurRadius: 12, SkewAngleX: 20, SkewAngleY: -5 };

  it('copies', () => {
    const { dashboardPackage, paths } = duplicateItems(open(both), screen, ['0']);
    expect(propsAt(dashboardPackage, paths[0] ?? '')).toMatchObject(effects);
  });

  it('a new widget, as large as they are drawn', () => {
    const before = open(both);
    const plan = widgetPlan(before, shown(before), ['0']);
    if ('refusal' in plan) throw new Error(plan.refusal);
    // tan 20° × 25 = 9.1 sideways, tan 5° × 25 = 2.2 up and down, and 12 for the blur.
    expect(plan.selection.box).toEqual({ left: 78, top: 85, width: 94, height: 80 });
    const { dashboardPackage } = selectionToWidget(before, plan.selection, 'New');
    const [item] = dashboardPackage.widgets[0]?.dashboard.Screens?.[0]?.Items ?? [];
    expect(item?.props).toMatchObject({ ...effects, Left: 22, Top: 15 });
  });

  it('says that a formula on them can reach past a new widget', () => {
    const bound = {
      ...both,
      Bindings: { BlurRadius: { Mode: 2, Formula: { Expression: '5' } } },
    };
    const before = open(bound);
    const plan = widgetPlan(before, shown(before), ['0']);
    if ('refusal' in plan) throw new Error(plan.refusal);
    expect(plan.changes).toEqual([expect.stringContaining('“it”')]);
  });
});

describe('the panel', () => {
  const kindsOf = (key: string) => SETTINGS.find((setting) => setting.key === key)?.kinds ?? [];
  const has = (key: string, kind: Item['kind']) => kindsOf(key).includes(kind);

  it('offers a layer neither, and a group no blur', () => {
    for (const key of ['BlurRadius', 'SkewAngleX', 'SkewAngleY']) {
      expect(has(key, 'Layer')).toBe(false);
      expect(has(key, 'Opaque')).toBe(false);
      expect(has(key, 'TextItem')).toBe(true);
    }
    expect(has('BlurRadius', 'GroupItem')).toBe(false);
    expect(has('SkewAngleX', 'GroupItem')).toBe(true);
    expect(has('BlurRadius', 'ButtonItem')).toBe(true);
  });
});
