import { createCanvas, type Canvas } from '@napi-rs/canvas';
import { describe, expect, it, vi } from 'vitest';
import type { JsonObject } from '../model/dashboard';
import { parseDjson } from '../model/parse-djson';
import { drawOutside } from './draw-outside';
import { drawScreen } from './draw-screen';
import { newPictureMemory } from './picture-memory';
import type { ScreenAssets } from './render-screen';
import { createTestSurface } from './test-fixtures/create-test-surface';

/** The area drawn, in dashboard pixels: 50 on every side of a 200 × 100 screen. */
const AROUND = 50;
const base = { width: 200, height: 100 };
const TYPE = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.';
const CLEAR = [0, 0, 0, 0];
/** 60 % of 255. */
const FADED = 153;
const RED = [255, 0, 0, FADED];

const item = (kind: string, props: JsonObject): JsonObject => ({
  $type: `${TYPE}${kind}, SimHub.Plugins`,
  Visible: true,
  ...props,
});
const box = ([Left = 0, Top = 0, Width = 0, Height = 0]: number[], props: JsonObject = {}) =>
  item('RectangleItem', { Left, Top, Width, Height, BackgroundColor: '#FFFF0000', ...props });
const group = ([Left = 0, Top = 0, Width = 0, Height = 0]: number[], props: JsonObject) =>
  item('GroupItem', { Left, Top, Width, Height, ...props });

function parse(...Items: JsonObject[]) {
  const json = JSON.stringify({
    BaseWidth: base.width,
    BaseHeight: base.height,
    BackgroundColor: '#FF00FF00',
    Screens: [{ BackgroundColor: '#FF0000FF', Background: 'photo', Items }],
  });
  const parsed = parseDjson(new TextEncoder().encode(json), 'outside.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  const screen = parsed.value.Screens?.[0];
  if (screen === undefined) throw new Error('Missing test screen');
  return { dashboard: parsed.value, screen };
}

const ASSETS: ScreenAssets<Canvas> = {
  fonts: { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() },
  images: new Map(),
  widgets: new Map(),
  widgetScreens: new Map(),
  layerCopies: new Map(),
  layerScreens: { below: [], above: [] },
  createSurface: createTestSurface,
};

type Parsed = ReturnType<typeof parse>;

function drawn({ dashboard, screen }: Parsed, more: Partial<ScreenAssets<Canvas>> = {}, ratio = 1) {
  const canvas = createCanvas(1, 1);
  const around = Math.round(AROUND * ratio);
  const part = drawOutside(canvas, dashboard, screen, { ...ASSETS, ...more }, ratio, {
    left: -around,
    top: -around,
    width: Math.round(base.width * ratio) + 2 * around,
    height: Math.round(base.height * ratio) + 2 * around,
  });
  if (part === null) throw new Error('Nothing drawn outside');
  const { left, top, width, height } = part;
  const ctx = canvas.getContext('2d');
  return {
    /** At a device pixel from the screen's top-left corner; clear where the canvas ends. */
    at: (x: number, y: number) =>
      x < left || y < top || x >= left + width || y >= top + height
        ? CLEAR
        : [...ctx.getImageData(x - left, y - top, 1, 1).data],
  };
}

const shown = (...items: JsonObject[]) => drawn(parse(...items));

describe('drawOutside', () => {
  it('draws the part of an item past each edge, faded, and nothing inside', () => {
    const { at } = shown(
      box([-20, 40, 40, 20]),
      box([180, 40, 40, 20]),
      box([90, -20, 20, 40]),
      box([90, 80, 20, 40]),
    );
    const outside = [at(-20, 50), at(-1, 50), at(200, 50), at(219, 50)];
    outside.push(at(100, -20), at(100, -1), at(100, 100), at(100, 119));
    expect(outside).toEqual(Array(8).fill(RED));
    expect([at(0, 50), at(199, 50), at(100, 0), at(100, 99)]).toEqual(Array(4).fill(CLEAR));
    expect([at(-21, 50), at(220, 50), at(100, -21), at(100, 120)]).toEqual(Array(4).fill(CLEAR));
  });

  it.each([0.33, 1.7, 3])('ends sharply where the screen begins at %s×', (ratio) => {
    const { at } = drawn(parse(box([-30, -30, 260, 160])), {}, ratio);
    const [right, bottom] = [Math.round(200 * ratio), Math.round(100 * ratio)];
    const y = Math.round(50 * ratio);
    const x = Math.round(100 * ratio);
    expect([at(-1, y), at(right, y), at(x, -1), at(x, bottom)]).toEqual(Array(4).fill(RED));
    expect([at(0, y), at(right - 1, y), at(x, 0), at(x, bottom - 1)]).toEqual(Array(4).fill(CLEAR));
  });

  it('draws an item that lies wholly outside, and no background', () => {
    // In opposite corners, so that the canvas holds all between them.
    const { at } = shown(box([210, 110, 30, 30]), box([-40, -40, 10, 10]));
    expect([at(225, 125), at(-35, -35)]).toEqual([RED, RED]);
    expect([at(-10, -10), at(225, 50), at(100, 125), at(100, 50)]).toEqual(Array(4).fill(CLEAR));
  });

  it('fades overlapping items as one', () => {
    const { at } = shown(
      box([-40, 10, 60, 60]),
      box([-30, 20, 50, 40], { BackgroundColor: '#FF0000FF' }),
    );
    expect(at(-35, 15)).toEqual(RED);
    expect(at(-10, 40)).toEqual([0, 0, 255, FADED]);
  });

  it('draws a turned one, a see-through group and a blurred one in full', () => {
    // 60 × 10 about 0, 20: a quarter turn takes it from 10 above the screen to 50 down it.
    expect(shown(box([-30, 15, 60, 10], { Rotation: 90 })).at(-3, -8)).toEqual(RED);
    const halved = group([-40, 20, 60, 60], {
      Opacity: 50,
      Childrens: [box([0, 0, 40, 60]), box([10, 10, 30, 40])],
    });
    const { at } = shown(halved);
    // Half of 60 %, also where its two items overlap.
    for (const [x, y] of [
      [-38, 25],
      [-20, 50],
    ] as const) {
      expect(Math.abs((at(x, y)[3] ?? 0) - FADED / 2)).toBeLessThan(2);
    }
    const blurred = shown(box([-40, 30, 30, 40], { BlurRadius: 9 }));
    expect(blurred.at(-25, 50)[3]).toBeGreaterThan(145);
    const spread = blurred.at(-8, 50)[3] ?? 0;
    expect(spread).toBeGreaterThan(10);
    expect(spread).toBeLessThan(70);
  });

  it('draws what a blur alone takes over the edge', () => {
    expect(shown(box([1, 20, 30, 30], { BlurRadius: 12 })).at(-1, 35)[3]).toBeGreaterThan(30);
  });

  it('goes on cutting off what leaves its group or widget', () => {
    const inside = [box([-45, -10, 90, 90])];
    expect(shown(group([-20, 20, 40, 40], { Childrens: inside })).at(-25, 30)).toEqual(CLEAR);
    expect(shown(group([-20, 20, 40, 40], { Childrens: inside })).at(-15, 30)).toEqual(RED);

    const widget = item('WidgetItem', {
      ...{ Left: -45, Top: 20, Width: 20, Height: 20 },
      FileName: 'w.djson',
      InitialScreenIndex: 0,
      AutoSize: false,
    });
    const dashboard = {
      ...{ BaseWidth: 20, BaseHeight: 20, BackgroundColor: '#FF00FFFF' },
      Screens: [parse(box([10, 0, 30, 10])).screen],
    };
    const { at } = drawn(parse(widget), {
      widgets: new Map([['w.djson', { dashboard, images: new Map() }]]),
    });
    expect(at(-30, 25)).toEqual(RED);
    // The widget's own background stays, up to its box.
    expect(at(-44, 25)).toEqual([0, 0, 255, FADED]);
    expect([at(-24, 25), at(-46, 25)]).toEqual([CLEAR, CLEAR]);
  });

  it('draws the items of layer screens over and under those of the screen', () => {
    const layer = (colour: string, width: number) => ({
      screen: parse(box([-40, 20, width, 20], { BackgroundColor: colour })).screen,
      widgetScreens: new Map(),
      layerCopies: new Map(),
    });
    const { at } = drawn(parse(box([-40, 20, 20, 20])), {
      layerScreens: { below: [layer('#FF0000FF', 30)], above: [layer('#FFFFFFFF', 10)] },
    });
    expect(at(-35, 30)).toEqual([255, 255, 255, FADED]);
    expect(at(-25, 30)).toEqual(RED);
    expect(at(-15, 30)).toEqual([0, 0, 255, FADED]);
  });

  it('draws every copy of a repeated layer that reaches outside', () => {
    const repeated = item('Layer', {
      Repetitions: 2,
      RepeatLeftOffset: 30,
      RepeatTopOffset: 0,
      Childrens: [box([150, 20, 20, 20])],
    });
    expect(shown(repeated).at(215, 30)).toEqual(RED);
  });

  it('leaves the canvas empty and draws nothing when no item shows outside', () => {
    const canvas = createCanvas(1, 1);
    const getContext = vi.spyOn(canvas, 'getContext');
    const area = { left: -50, top: -50, width: 300, height: 200 };
    const draw = ({ dashboard, screen }: Parsed, within = area) =>
      drawOutside(canvas, dashboard, screen, ASSETS, 1, within);
    const inside = [
      box([0, 0, 200, 100]),
      // Turned onto the screen's own edges, which rounding takes a hair past them.
      box([50, -50, 100, 200], { Rotation: 90 }),
      box([-20, 0, 50, 50], { Visible: false }),
      box([-20, 0, 50, 50], { Opacity: 0 }),
      group([0, 0, 40, 40], { Childrens: [box([-30, 0, 20, 20])] }),
    ];
    expect(draw(parse(...inside))).toBeNull();
    expect(canvas.width).toBe(0);
    // Outside the screen, and outside the area.
    expect(draw(parse(box([-90, 0, 30, 30])))).toBeNull();
    // The area holds only what is inside the screen.
    const zoomedIn = { left: 10, top: 10, width: 50, height: 50 };
    expect(draw(parse(box([-20, 0, 50, 50])), zoomedIn)).toBeNull();
    expect(getContext).not.toHaveBeenCalled();

    // No larger than the items that reach outside, as far as the area goes.
    const part = draw(parse(...inside, box([-80.5, 0, 90, 50]), box([0, 90, 20.5, 20])));
    expect(part).toEqual({ left: -50, top: 0, width: 71, height: 110 });
    expect([canvas.width, canvas.height]).toEqual([71, 110]);
    expect(draw(parse(...inside))).toBeNull();
    expect(canvas.width).toBe(0);
  });

  it('keeps blurred pictures apart from the screen’s, and right when the view moves', () => {
    const { dashboard, screen } = parse(
      box([-40, 30, 60, 40], { BlurRadius: 9 }),
      box([150, -30, 60, 50], { BlurRadius: 12 }),
    );
    const memories = { screen: newPictureMemory<Canvas>(), outside: newPictureMemory<Canvas>() };
    const both = (left: number, pictures?: typeof memories) => {
      const [inner, outer] = [createCanvas(1, 1), createCanvas(1, 1)];
      const draw = { left, top: -50, width: 300, height: 200 };
      const own = pictures && { pictures: pictures.screen };
      drawScreen(inner, dashboard, screen, { ...ASSETS, ...own }, 1);
      const others = pictures && { pictures: pictures.outside };
      drawOutside(outer, dashboard, screen, { ...ASSETS, ...others }, 1, draw);
      return [inner, outer].map((canvas) =>
        canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height),
      );
    };
    const settle = (left: number) => {
      for (let i = 0; i < 4; i++) {
        const kept = both(left, memories);
        const fresh = both(left);
        for (const [n, { data }] of kept.entries()) {
          const off = data.reduce(
            (most, value, at) => Math.max(most, Math.abs(value - (fresh[n]?.data[at] ?? NaN))),
            0,
          );
          expect(off).toBeLessThan(3);
        }
      }
    };
    settle(-50);
    settle(-43);
    expect(memories.outside.present.size).toBe(2);
  });
});

describe('drawScreen', () => {
  it('still ends at the edge: an item that crosses it is not faded inside, and not drawn past it', () => {
    const { dashboard, screen } = parse(box([-20, 20, 60, 20]));
    const canvas = createCanvas(1, 1);
    drawScreen(canvas, dashboard, screen, ASSETS, 1);
    expect([canvas.width, canvas.height]).toEqual([200, 100]);
    expect([...canvas.getContext('2d').getImageData(0, 30, 1, 1).data]).toEqual([255, 0, 0, 255]);
  });
});
