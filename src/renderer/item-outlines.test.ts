import { createCanvas, type Canvas, type Image } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import type { Item, JsonObject } from '../model/dashboard';
import { parseDjson } from '../model/parse-djson';
import { drawScreen } from './draw-screen';
import {
  itemAtPoint,
  itemOutlines,
  itemsTouching,
  outlineCorners,
  outlinesAndExtents,
  type ItemOutline,
  type OutlineAssets,
} from './item-outlines';
import type { ScreenAssets } from './render-screen';
import { createTestSurface } from './test-fixtures/create-test-surface';

const base = { width: 400, height: 300 };

function item(kind: string, box: number[], props: JsonObject = {}): JsonObject {
  const [Left = 0, Top = 0, Width = 0, Height = 0] = box;
  return {
    $type: `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${kind}, SimHub.Plugins`,
    Visible: true,
    ...{ Left, Top, Width, Height },
    ...props,
  };
}

const rect = (box: number[], props: JsonObject = {}) => item('RectangleItem', box, props);

const group = (box: number[], props: JsonObject, ...Childrens: JsonObject[]) =>
  item('GroupItem', box, { ...props, Childrens });

function layer(props: JsonObject, ...Childrens: JsonObject[]): JsonObject {
  return {
    $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.Layer, SimHub.Plugins',
    Visible: true,
    ...props,
    Childrens,
  };
}

function parse(items: JsonObject[]) {
  const json = JSON.stringify({
    BaseWidth: base.width,
    BaseHeight: base.height,
    BackgroundColor: '#FF000000',
    Screens: [{ BackgroundColor: '#00000000', Items: items }],
  });
  const parsed = parseDjson(new TextEncoder().encode(json), 'outlines.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  const screen = parsed.value.Screens?.[0];
  if (screen === undefined) throw new Error('Missing test screen');
  return { dashboard: parsed.value, screen };
}

const NO_ASSETS: OutlineAssets = {
  images: new Map(),
  widgets: new Map(),
  widgetScreens: new Map(),
  layerCopies: new Map(),
};

function outlinesOf(items: JsonObject[], assets: Partial<OutlineAssets> = {}): ItemOutline[] {
  return itemOutlines(base, parse(items).screen, { ...NO_ASSETS, ...assets });
}

function outlineOf(outlines: ItemOutline[], path: string): ItemOutline {
  const found = outlines.find((outline) => outline.path === path && !outline.copy);
  if (found === undefined) throw new Error(`No outline of ${path}`);
  return found;
}

/** The corners as `[x, y]`, from the item's own top-left one. */
function cornersOf(outline: ItemOutline): number[][] {
  // Adding 0 turns -0 into 0.
  return outlineCorners(outline).map(({ x, y }) => [round(x), round(y)]);
}

const round = (value: number) => Math.round(value * 1e6) / 1e6 + 0;

const cornersAt = (items: JsonObject[], path: string, assets?: Partial<OutlineAssets>) =>
  cornersOf(outlineOf(outlinesOf(items, assets), path));

const hit = (items: JsonObject[], x: number, y: number, assets?: Partial<OutlineAssets>) =>
  itemAtPoint(outlinesOf(items, assets), { x, y });

describe('itemOutlines', () => {
  it('turns a rotated item about its centre', () => {
    // Centre (60, 45); the top-left corner, 50 left and 25 above it, ends 25 right and 50 above.
    expect(cornersAt([rect([10, 20, 100, 50], { Rotation: 90 })], '0')).toEqual([
      [85, -5],
      [85, 95],
      [35, 95],
      [35, -5],
    ]);
  });

  it('places an item in a rotated group, turned itself or not', () => {
    // The group's centre is (200, 150). Unturned, the child's top-left corner is at (110, 120).
    const items = [
      group(
        [100, 100, 200, 100],
        { Rotation: 90 },
        rect([10, 20, 40, 30]),
        rect([10, 20, 40, 30], { Rotation: 90 }),
      ),
    ];
    expect(cornersAt(items, '0.0')).toEqual([
      [230, 60],
      [230, 100],
      [200, 100],
      [200, 60],
    ]);
    // Same centre, (215, 80), and half a turn in all.
    expect(cornersAt(items, '0.1')).toEqual([
      [235, 95],
      [195, 95],
      [195, 65],
      [235, 65],
    ]);
  });

  it('uses the places a stacking group gives its items', () => {
    const items = [
      group(
        [50, 50, 100, 100],
        { ChildsPositioning: 1 },
        rect([5, 90, 40, 20]),
        rect([0, 0, 10, 70], { Visible: false }),
        rect([5, 90, 40, 30]),
      ),
    ];
    // Under the first one, 20 high; the hidden one takes no room.
    expect(cornersAt(items, '0.2')).toEqual([
      [55, 70],
      [95, 70],
      [95, 100],
      [55, 100],
    ]);
  });

  it('sizes an automatic-size image by its image, a widget by its file', () => {
    const images = new Map([
      ['logo', { bitmap: { width: 9, height: 9 }, size: { width: 40, height: 20 } }],
    ]);
    const image = item('ImageItem', [10, 20, 5, 5], {
      Image: 'logo',
      AutoSize: true,
      AutoSizeScale: 2,
    });
    expect(outlineOf(outlinesOf([image], { images }), '0').box).toEqual({
      left: 10,
      top: 20,
      width: 80,
      height: 40,
    });
    const file = { BaseWidth: 60, BaseHeight: 30, Screens: [{ Items: [] }] };
    const widgets = new Map([['gear.djson', { dashboard: file, images: new Map() }]]);
    const widget = item('WidgetItem', [10, 20, 5, 5], {
      FileName: 'Gear.djson',
      InitialScreenIndex: 0,
      AutoSize: true,
    });
    const box = { left: 10, top: 20, width: 60, height: 30 };
    expect(outlineOf(outlinesOf([widget], { widgets }), '0').box).toEqual(box);
    expect(outlineOf(outlinesOf([widget]), '0').box).toEqual({ ...box, width: 5, height: 5 });
  });

  it("gives each copy of a repeated layer's items the original's path", () => {
    const outlines = outlinesOf([
      layer({ Repetitions: 2, RepeatLeftOffset: 30, RepeatTopOffset: 5 }, rect([10, 20, 20, 10])),
    ]);
    const items = outlines.filter(({ layer }) => !layer);
    expect(items.map(({ path, copy }) => [path, copy])).toEqual([
      ['0.0', false],
      ['0.0', true],
      ['0.0', true],
    ]);
    expect(items.map((outline) => cornersOf(outline)[0])).toEqual([
      [10, 20],
      [40, 25],
      [70, 30],
    ]);
  });

  it('places the computed items of a copy', () => {
    const own = [
      layer({ Repetitions: 1, RepeatLeftOffset: 100, RepeatTopOffset: 0 }, rect([0, 0, 10, 10])),
    ];
    const computed: Item[] = parse([rect([50, 0, 10, 10])]).screen.Items ?? [];
    const layerCopies = new Map([['0@2', computed]]);
    expect(hit(own, 105, 5, { layerCopies })).toBeNull();
    expect(hit(own, 155, 5, { layerCopies })).toBe('0.0');
  });

  it('tells how far an item reaches over all copies of its layer', () => {
    const own = [layer({ Repetitions: 1, RepeatLeftOffset: 100 }, rect([0, 0, 10, 10]))];
    const computed: Item[] = parse([rect([50, 0, 10, 10])]).screen.Items ?? [];
    const layerCopies = new Map([['0@2', computed]]);
    const { extents } = outlinesAndExtents(base, parse(own).screen, { ...NO_ASSETS, layerCopies });
    // In the layer's coordinates, so without the distance between the copies.
    expect(extents.get('0.0')?.visible).toEqual({ left: 0, top: 0, width: 60, height: 10 });
  });

  it('surrounds the visible contents of a layer, along the edges of the group it is in', () => {
    const contents = layer(
      {},
      rect([10, 10, 20, 10]),
      rect([50, 30, 10, 10]),
      rect([90, 90, 10, 10], { Visible: false }),
    );
    expect(outlineOf(outlinesOf([contents]), '0').box).toEqual({
      left: 10,
      top: 10,
      width: 50,
      height: 30,
    });
    // As the rotated group's child above, for a box from (10, 10) to (60, 40) in the group.
    expect(cornersAt([group([100, 100, 200, 100], { Rotation: 90 }, contents)], '0.0')).toEqual([
      [240, 60],
      [240, 110],
      [210, 110],
      [210, 60],
    ]);
  });

  it('surrounds a turned item and the copies of a layer inside a layer', () => {
    const repeated = layer({ Repetitions: 1, RepeatTopOffset: 50 }, rect([0, 0, 10, 10]));
    // 40 × 20 about (120, 110), a quarter turn: from (110, 90) to (130, 130).
    const outer = layer({}, repeated, rect([100, 100, 40, 20], { Rotation: 90 }));
    const { left, top, width, height } = outlineOf(outlinesOf([outer]), '0').box;
    expect([left, top, width, height].map(round)).toEqual([0, 0, 130, 130]);
  });

  it('marks as hidden what is not drawn, with everything in it', () => {
    const outlines = outlinesOf([
      rect([0, 0, 10, 10], { Visible: false }),
      rect([0, 0, 10, 10], { Opacity: 0 }),
      group([0, 0, 50, 50], { Visible: false }, rect([0, 0, 10, 10])),
      layer({ Repetitions: -1 }, rect([5, 6, 7, 8])),
      layer({}, rect([5, 6, 7, 8], { Visible: false })),
      rect([0, 0, 10, 10]),
      rect([0, 0, 10, 10], { Opacity: 0, BlinkEnabled: true }),
    ]);
    expect(Object.fromEntries(outlines.map(({ path, hidden }) => [path, hidden]))).toEqual({
      '0': true,
      '1': true,
      '2': true,
      '2.0': true,
      '3': true,
      '3.0': true,
      '4': true,
      '4.0': true,
      '5': false,
      '6': false,
    });
    expect(outlineOf(outlines, '3').box).toEqual({ left: 5, top: 6, width: 7, height: 8 });
  });

  it('outlines an item of an unsupported type, and none without a box', () => {
    const outlines = outlinesOf([item('DialGaugeItem', [1, 2, 3, 4]), layer({}), rect([])]);
    expect(outlines.map(({ path }) => path)).toEqual(['0', '2']);
    const noWidth: JsonObject = { ...rect([1, 2, 3, 4]) };
    delete noWidth['Width'];
    expect(outlinesOf([noWidth])).toEqual([]);
  });
});

it('hits transparent items and their children by point and box, but skips switched-off items', () => {
  const box = [0, 0, 20, 20];
  const items = [
    rect(box),
    rect(box, { Opacity: 0 }),
    group(box, { Opacity: 0 }, rect([0, 0, 10, 10])),
    rect(box, { Visible: false }),
    group(box, { Visible: false }, rect(box)),
    layer({ Repetitions: -1 }, rect(box)),
  ];
  expect(hit(items, 5, 5)).toBe('2.0');
  expect(hit(items.slice(0, 2), 5, 5)).toBe('1');
  expect(itemsTouching(outlinesOf(items), { left: 2, top: 2, width: 4, height: 4 })).toEqual([
    '0',
    '1',
    '2',
    '2.0',
  ]);
});

describe('itemAtPoint', () => {
  it('hits the frontmost visible item', () => {
    const items = [
      rect([0, 0, 100, 100]),
      rect([20, 20, 40, 40], { BackgroundColor: '#00FFFFFF' }),
      rect([20, 20, 40, 40], { Visible: false }),
    ];
    expect(hit(items, 30, 30)).toBe('1');
    expect(hit(items, 10, 10)).toBe('0');
    expect(hit(items, 200, 200)).toBeNull();
  });

  it('hits the turned box of an item, also at the corner of an ellipse', () => {
    // 100 × 20 about (60, 60), a quarter turn: 50 to 70 across, 10 to 110 down.
    const turned = [item('EllipseItem', [10, 50, 100, 20], { Rotation: 90 })];
    expect(hit(turned, 51, 11)).toBe('0');
    expect(hit(turned, 15, 60)).toBeNull();
  });

  it("hits nothing of an item where its group's border, corner or edge cuts it off", () => {
    const child = rect([-50, -50, 300, 300]);
    const clipped = [
      group([100, 100, 100, 100], { BorderStyle: { BorderLeft: 10, BorderTop: 10 } }, child),
    ];
    expect(hit(clipped, 95, 150)).toBeNull();
    expect(hit(clipped, 105, 150)).toBe('0');
    expect(hit(clipped, 115, 150)).toBe('0.0');
    const rounded = [group([100, 100, 100, 100], { BorderStyle: { RadiusTopLeft: 40 } }, child)];
    expect(hit(rounded, 105, 105)).toBe('0');
    expect(hit(rounded, 115, 115)).toBe('0.0');
    expect(hit(rounded, 195, 195)).toBe('0.0');
  });

  it('hits an item where it lies outside the screen, and one that lies there altogether', () => {
    const items = [rect([-20, 0, 50, 50]), rect([500, 400, 50, 50])];
    expect(hit(items, -5, 10)).toBe('0');
    expect(hit(items, 510, 410)).toBe('1');
    expect(hit(items, -30, 10)).toBeNull();
  });

  it('hits an item in the hidden half of its blink, and those in a layer in it', () => {
    const off = { BlinkEnabled: true, Opacity: 0 };
    expect(hit([rect([0, 0, 10, 10], off)], 5, 5)).toBe('0');
    expect(hit([layer(off, rect([0, 0, 10, 10]))], 5, 5)).toBe('0.0');
    expect(hit([rect([0, 0, 10, 10], { ...off, Visible: false })], 5, 5)).toBeNull();
  });

  it('hits the items that contain no others exactly where they are drawn', () => {
    const red = { BackgroundColor: '#FFFF0000' };
    const items = [
      group(
        [60, 60, 180, 120],
        {
          Rotation: 30,
          BorderStyle: { BorderColor: '#00000000', BorderRight: 12, RadiusBottomRight: 50 },
        },
        group(
          [90, -20, 80, 200],
          { Rotation: 20, ChildsPositioning: 1, ChildsPositioningAlignment: 1 },
          rect([10, 500, 70, 40], { ...red, Rotation: -35 }),
          rect([-30, 0, 90, 60], red),
        ),
        layer(
          { Repetitions: 3, RepeatLeftOffset: 25, RepeatTopOffset: 18 },
          rect([8, 8, 14, 14], red),
        ),
        rect([110, 50, 100, 100], red),
      ),
      rect([300, 200, 80, 40], { ...red, Rotation: 45, Visible: false }),
      rect([290, 20, 200, 60], { ...red, Rotation: 15 }),
    ];
    const { dashboard, screen } = parse(items);
    const canvas = createCanvas(1, 1);
    const assets: ScreenAssets<Canvas | Image> = {
      fonts: { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() },
      images: new Map(),
      widgets: new Map(),
      widgetScreens: new Map(),
      layerCopies: new Map(),
      layerScreens: { below: [], above: [] },
      createSurface: createTestSurface,
    };
    // Twice the size, so that each point tested lies in the middle of four pixels.
    drawScreen(canvas, dashboard, screen, assets, 2);
    const { data } = canvas.getContext('2d').getImageData(0, 0, 800, 600);
    const at = (x: number, y: number) => {
      const start = (y * 800 + x) * 4;
      return data.slice(start, start + 3).join();
    };
    const outlines = itemOutlines(base, screen, assets);
    const counts = { red: 0, black: 0 };
    for (let y = 1; y < 300; y++) {
      for (let x = 1; x < 400; x++) {
        const around = [
          at(2 * x - 1, 2 * y - 1),
          at(2 * x, 2 * y - 1),
          at(2 * x - 1, 2 * y),
          at(2 * x, 2 * y),
        ];
        const drawn = around.every((color) => color === '255,0,0')
          ? 'red'
          : around.every((color) => color === '0,0,0')
            ? 'black'
            : null;
        // On an edge, where the colours mix.
        if (drawn === null) continue;
        const path = itemAtPoint(outlines, { x, y });
        const expected = path === null || path === '0' || path === '0.0' ? 'black' : 'red';
        if (drawn !== expected) {
          throw new Error(`(${String(x)}, ${String(y)}) is ${drawn} but hits ${String(path)}`);
        }
        counts[expected]++;
      }
    }
    expect(Math.min(counts.red, counts.black)).toBeGreaterThan(10_000);
  });
});

describe('itemsTouching', () => {
  const touching = (items: JsonObject[], box: number[]) => {
    const [left = 0, top = 0, width = 0, height = 0] = box;
    return itemsTouching(outlinesOf(items), { left, top, width, height });
  };

  it('finds the visible items with any part in the box, layers left out', () => {
    const items = [
      rect([0, 0, 50, 50]),
      rect([100, 0, 50, 50]),
      rect([0, 0, 50, 50], { Visible: false }),
      layer({}, rect([0, 100, 20, 20]), rect([200, 200, 20, 20])),
    ];
    expect(touching(items, [40, 10, 10, 5])).toEqual(['0']);
    expect(touching(items, [40, 10, 70, 5])).toEqual(['0', '1']);
    // Between the layer's two items.
    expect(touching(items, [100, 100, 20, 20])).toEqual([]);
    expect(touching(items, [-10, 90, 300, 200])).toEqual(['3.0', '3.1']);
  });

  it('tests the turned box, not the box around it', () => {
    // A square with its corners up, down and to the sides, 50 from its centre (100, 100).
    const side = Math.SQRT2 * 50;
    const items = [rect([100 - side / 2, 100 - side / 2, side, side], { Rotation: 45 })];
    expect(touching(items, [50, 50, 20, 20])).toEqual([]);
    expect(touching(items, [50, 50, 30, 30])).toEqual(['0']);
    expect(touching(items, [95, 95, 1, 1])).toEqual(['0']);
  });

  it("leaves out what a group's edge cuts off, and names a repeated item once", () => {
    const items = [
      group([0, 0, 50, 50], {}, rect([40, 40, 100, 100])),
      layer({ Repetitions: 3, RepeatLeftOffset: 20, RepeatTopOffset: 0 }, rect([200, 0, 10, 10])),
    ];
    expect(touching(items, [60, 60, 20, 20])).toEqual([]);
    expect(touching(items, [45, 45, 20, 20])).toEqual(['0', '0.0']);
    expect(touching(items, [215, 0, 100, 20])).toEqual(['1.0']);
  });
});
