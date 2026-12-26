// Blur and skew against docs/format/simhub-item-model.md, "Effects".
import { createCanvas, type Canvas } from '@napi-rs/canvas';
import { strToU8 } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import type { Item, JsonObject, Screen } from '../model/dashboard';
import { parseDjson } from '../model/parse-djson';
import { drawScreen } from './draw-screen';
import {
  itemAtPoint,
  itemOutlines,
  outlineCorners,
  outlinesAndExtents,
  type OutlineAssets,
} from './item-outlines';
import { newPictureMemory, type PictureMemory } from './picture-memory';
import type { ScreenAssets } from './render-screen';
import { createTestSurface } from './test-fixtures/create-test-surface';
import { NO_WIDGETS } from './test-fixtures/no-widgets';

const base = { width: 200, height: 100 };

const typed = (type: string, props: JsonObject): JsonObject => ({
  $type: `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${type}, SimHub.Plugins`,
  Name: 'it',
  Visible: true,
  ...props,
});
/** A red 40 × 40 square about 100, 50. */
const square = (props: JsonObject = {}, type = 'RectangleItem') =>
  typed(type, {
    Left: 80,
    Top: 30,
    Width: 40,
    Height: 40,
    BackgroundColor: '#FFFF0000',
    ...props,
  });
const layer = (props: JsonObject, ...Childrens: JsonObject[]) =>
  typed('Layer', { ...props, Childrens });

function screenOf(...Items: JsonObject[]): Screen {
  const json = JSON.stringify({ Screens: [{ BackgroundColor: '#FF000000', Items }] });
  const parsed = parseDjson(strToU8(json), 'Test.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.value.Screens?.[0] ?? {};
}

const ASSETS = {
  ...NO_WIDGETS,
  fonts: { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() },
  images: new Map(),
  createSurface: createTestSurface,
};

function draw(screen: Screen, scale = 1, more: Partial<ScreenAssets<Canvas>> = {}) {
  const canvas = createCanvas(1, 1);
  const dashboard = {
    BaseWidth: base.width,
    BaseHeight: base.height,
    BackgroundColor: '#FF000000',
  };
  const { warnings } = drawScreen<Canvas>(canvas, dashboard, screen, { ...ASSETS, ...more }, scale);
  const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  const rgb = (x: number, y: number) => [
    ...pixels.subarray((y * canvas.width + x) * 4, (y * canvas.width + x) * 4 + 3),
  ];
  return { rgb, red: (x: number, y: number) => rgb(x, y)[0] ?? NaN, warnings, pixels };
}

const shown = (...items: JsonObject[]) => draw(screenOf(...items));

/** Which of the points, from the centre of the square, are painted. */
const painted = (props: JsonObject, points: [number, number][]) => {
  const { red } = shown(square(props));
  return points.map(([x, y]) => red(100 + x, 50 + y) === 255);
};

/** What is left of 255 at `distance` pixels outside the edge of something large, blurred. */
function faded(distance: number, deviation: number): number {
  let part = 0;
  const step = 0.01;
  for (let z = distance / deviation; z < 6; z += step) {
    part += (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) * step;
  }
  return part * 255;
}

describe('skew', () => {
  it('slants sideways about the centre of the item, the top to the left', () => {
    const points: [number, number][] = [
      [-35, -18],
      [35, 18],
      [18, -18],
      [-18, 18],
      [0, 0],
    ];
    expect(painted({ SkewAngleX: 45 }, points)).toEqual([true, true, false, false, true]);
    expect(painted({ SkewAngleX: -45 }, points)).toEqual([false, false, true, true, true]);
  });

  it('slants up and down about the centre of the item, the right side down', () => {
    const points: [number, number][] = [
      [-18, -35],
      [18, 35],
      [18, -18],
      [-18, 18],
    ];
    expect(painted({ SkewAngleY: 45 }, points)).toEqual([true, true, false, false]);
  });

  it('applies both angles at once, not one after the other', () => {
    // tan 30° = 0.577: the corner at -20, -20 goes to -31.5, -31.5. One after the other, one of the
    // two would go on to -38.2.
    const [outline] = itemOutlines(
      base,
      screenOf(square({ SkewAngleX: 30, SkewAngleY: 30 })),
      ASSETS,
    );
    const [corner] = outline === undefined ? [] : outlineCorners(outline);
    expect(corner?.x).toBeCloseTo(100 - 31.547, 2);
    expect(corner?.y).toBeCloseTo(50 - 31.547, 2);
  });

  it('comes before the rotation', () => {
    // Slanted by 45°, the square reaches from -40, -20 to 40, 20; a quarter turn takes these corners
    // to 20, -40 and -20, 40. Turned first, it would reach to the sides.
    const points: [number, number][] = [
      [15, -30],
      [-15, 30],
      [30, 15],
      [-30, -15],
    ];
    expect(painted({ SkewAngleX: 45, Rotation: 90 }, points)).toEqual([true, true, false, false]);
  });

  it('is where the outline is and a click finds the item, in a turned group too', () => {
    const group = typed('GroupItem', {
      Left: 40,
      Top: 0,
      Width: 120,
      Height: 100,
      Rotation: 20,
      SkewAngleY: 15,
      Childrens: [square({ Left: 35, SkewAngleX: 40, Rotation: 10 })],
    });
    const screen = screenOf(group);
    const outlines = itemOutlines(base, screen, ASSETS);
    const { red } = draw(screen);
    let compared = 0;
    for (let y = 1; y < 99; y++) {
      for (let x = 1; x < 199; x++) {
        const around = [red(x - 1, y - 1), red(x + 1, y - 1), red(x - 1, y + 1), red(x + 1, y + 1)];
        if (new Set([...around, red(x, y)]).size > 1) continue;
        const found = itemAtPoint(outlines, { x: x + 0.5, y: y + 0.5 }) === '0.0';
        expect([x, y, found]).toEqual([x, y, red(x, y) === 255]);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(10_000);
  });

  it.each([
    [90, 0],
    [0, 90],
    [90, 90],
    [45, 45],
    [-45, -45],
    [89.999999, -270],
    [135, 45],
  ])('stays finite and can be clicked at %s° and %s°', (SkewAngleX, SkewAngleY) => {
    const screen = screenOf(square({ SkewAngleX, SkewAngleY, BlurRadius: 5 }));
    draw(screen);
    const outlines = itemOutlines(base, screen, ASSETS);
    const [outline] = outlines;
    if (outline === undefined) throw new Error('No outline');
    for (const { x, y } of outlineCorners(outline)) {
      expect(Math.abs(x)).toBeLessThan(1e5);
      expect(Math.abs(y)).toBeLessThan(1e5);
    }
    expect(itemAtPoint(outlines, { x: 100, y: 50 })).toBe('0');
  });
});

describe('blur', () => {
  it('is a Gaussian one of a third of the radius, inside and outside the edge', () => {
    const { red } = shown(square({ BlurRadius: 12 }));
    // The right edge is at 120; pixel centres lie half a pixel on.
    for (const distance of [-8.5, -4.5, -0.5, 0.5, 4.5, 8.5]) {
      const expected = faded(distance, 4);
      expect(Math.abs(red(119.5 + distance, 50) - expected)).toBeLessThan(5);
    }
    expect(red(135, 50)).toBe(0);
  });

  it('grows with the zoom', () => {
    const { red } = draw(screenOf(square({ BlurRadius: 12 })), 2);
    expect(Math.abs(red(248, 100) - faded(8.5, 8))).toBeLessThan(5);
  });

  it.each([0, -20, 0.9])('does nothing at %s', (BlurRadius) => {
    expect(shown(square({ BlurRadius })).pixels).toEqual(shown(square()).pixels);
  });

  it('spreads no further than a radius of 100 does', () => {
    const at = (BlurRadius: number) => shown(square({ BlurRadius })).pixels;
    expect(at(5000)).toEqual(at(100));
    expect(at(100)).not.toEqual(at(80));
  });

  it('takes in the border and the background, as one picture', () => {
    const { rgb } = shown(
      square({
        BlurRadius: 9,
        BorderStyle: {
          BorderColor: '#FF0000FF',
          BorderTop: 6,
          BorderBottom: 6,
          BorderLeft: 6,
          BorderRight: 6,
        },
      }),
    );
    const [red = 0, , blue = 0] = rgb(114, 50);
    expect(red).toBeGreaterThan(60);
    expect(blue).toBeGreaterThan(60);
    // Only the border's colour spreads outside.
    const [outsideRed = 0, , outsideBlue = 0] = rgb(121, 50);
    expect(outsideBlue).toBeGreaterThan(50);
    expect(outsideRed).toBeLessThan(15);
  });

  it('is the same along the sides of a turned item', () => {
    const { red } = shown(square({ BlurRadius: 12, Rotation: 45 }));
    // 3 px outside the middle of the lower right side, which is 20 from the centre.
    expect(Math.abs(red(116, 66) - faded(23.3 - 20, 4))).toBeLessThan(12);
    expect(red(100, 50)).toBeGreaterThan(250);
  });

  it('spreads into the screen from an item next to it', () => {
    const { red } = shown(square({ Left: -40, BlurRadius: 12 }));
    expect(Math.abs(red(0, 50) - faded(0.5, 4))).toBeLessThan(5);
  });

  it('fades with the opacity, its own and that of its layer', () => {
    const own = shown(square({ BlurRadius: 12, Opacity: 50 }));
    const both = shown(layer({ Opacity: 50 }, square({ BlurRadius: 12 })));
    for (const { red } of [own, both]) {
      expect(Math.abs(red(100, 50) - 128)).toBeLessThan(3);
      expect(Math.abs(red(124, 50) - faded(4.5, 4) / 2)).toBeLessThan(5);
    }
  });

  it('leaves the outline as it is, but counts for what a group has to hold', () => {
    const screen = screenOf(layer({}, square({ BlurRadius: 12 })));
    const { outlines, extents } = outlinesAndExtents(base, screen, ASSETS);
    const box = { left: 80, top: 30, width: 40, height: 40 };
    expect(outlines.map((outline) => outline.box)).toEqual([box, box]);
    const spread = { left: 68, top: 18, width: 64, height: 64 };
    expect(extents.get('0')).toEqual({ visible: spread, all: spread });
    expect(extents.get('0.0')).toEqual({ visible: spread, all: spread });
  });

  it('is said not to be drawn on a group and a layer', () => {
    const box = {
      Left: 60,
      Top: 10,
      Width: 80,
      Height: 80,
      Childrens: [square({ Left: 20, Top: 20 })],
    };
    const sharp = shown(typed('GroupItem', box));
    const group = shown(typed('GroupItem', { ...box, BlurRadius: 12 }));
    expect(group.pixels).toEqual(sharp.pixels);
    expect(group.warnings).toEqual([
      'GroupItem "it" has a blur (BlurRadius), which is not drawn on groups.',
    ]);
    expect(shown(layer({ BlurRadius: 12 }, square())).warnings).toEqual([
      'Layer "it" has a blur (BlurRadius), which is not drawn on layers.',
    ]);
    expect(shown(layer({ BlurRadius: -1 }, square())).warnings).toEqual([]);
  });
});

describe('blurred items of a screen drawn again and again', () => {
  const start = () => {
    const pictures: PictureMemory<Canvas> = newPictureMemory();
    const createSurface = vi.fn(createTestSurface);
    /** The surfaces made for a drawing, which must be as one without memory. */
    return (
      screen: Screen,
      more: Partial<OutlineAssets & ScreenAssets<Canvas>> = {},
      scale = 1,
    ) => {
      createSurface.mockClear();
      const { pixels, warnings } = draw(screen, scale, { ...more, pictures, createSurface });
      const fresh = draw(screen, scale, more);
      const off = pixels.reduce((most, value, i) => {
        return Math.max(most, Math.abs(value - (fresh.pixels[i] ?? 0)));
      }, 0);
      expect(off).toBeLessThan(3);
      expect(warnings).toEqual(fresh.warnings);
      return createSurface.mock.calls.length;
    };
  };
  const blurred = square({ BlurRadius: 12, Opacity: 80 });
  /** The same screen with other items, but `kept` the same objects. */
  const withItems = (screen: Screen, ...Items: Item[]): Screen => ({ ...screen, Items });

  it('are blurred again only when they changed', () => {
    const surfaces = start();
    const screen = screenOf(blurred, square({ Left: 10, BlurRadius: 6 }));
    const [first, second] = screen.Items ?? [];
    if (first === undefined || second === undefined) throw new Error('No items');
    // Drawn for the first time, then with a picture to keep, then from the pictures.
    expect([surfaces(screen), surfaces(screen), surfaces(screen), surfaces(screen)]).toEqual([
      2, 4, 0, 0,
    ]);
    const [changed] =
      screenOf(square({ BlurRadius: 12, BackgroundColor: '#FF00FF00' })).Items ?? [];
    if (changed === undefined) throw new Error('No item');
    expect(surfaces(withItems(screen, changed, second))).toBe(1);
    // Gone for one drawing, its picture is gone.
    expect(surfaces(withItems(screen, first, second))).toBe(1);
  });

  it('follow what changes around them: the zoom, their group, the images', () => {
    const surfaces = start();
    const group = (Rotation: number) =>
      typed('GroupItem', {
        Left: 0,
        Top: 0,
        Width: 200,
        Height: 100,
        Rotation,
        Childrens: [blurred],
      });
    const screen = screenOf(group(0));
    const [turned] = screenOf(group(30)).Items ?? [];
    const [holder] = screen.Items ?? [];
    if (turned?.kind !== 'GroupItem' || holder?.kind !== 'GroupItem') throw new Error('No group');
    const settle = (settled: Screen, more = {}, scale = 1) => {
      surfaces(settled, more, scale);
      surfaces(settled, more, scale);
      expect(surfaces(settled, more, scale)).toBe(0);
    };
    settle(screen);
    const { Childrens = [] } = holder.props;
    settle(withItems(screen, { ...turned, props: { ...turned.props, Childrens } }));
    settle(screen, {}, 2);
    expect(surfaces(screen, { images: new Map() }, 2)).toBeGreaterThan(0);
  });

  it('are kept for every copy of a layer, with what drawing them warned about', () => {
    const surfaces = start();
    const odd = square({ BlurRadius: 3, BackgroundColor: 'odd' });
    const screen = screenOf(layer({ Repetitions: 2, RepeatTopOffset: 5 }, odd));
    expect(draw(screen).warnings).not.toEqual([]);
    surfaces(screen);
    surfaces(screen);
    expect(surfaces(screen)).toBe(0);
  });

  it('are not kept when they hold items, which can change on their own', () => {
    const surfaces = start();
    const button = { Childrens: [], IsEnabled: true, BlurRadius: 12 };
    const screen = screenOf(square(button, 'ButtonItem'));
    expect([surfaces(screen), surfaces(screen), surfaces(screen)]).toEqual([1, 1, 1]);
  });
});
