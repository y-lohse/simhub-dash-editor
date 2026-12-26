import { readFileSync } from 'node:fs';
import { createCanvas, loadImage, type Image } from '@napi-rs/canvas';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Item, LinearGaugeItemProps } from '../model/dashboard';
import type { Box } from './geometry';
import type { LoadedImage } from './images';
import { fillBox, fillFraction } from './linear-gauge-item';
import { renderScreen } from './render-screen';
import { createTestSurface } from './test-fixtures/create-test-surface';
import { NO_WIDGETS } from './test-fixtures/no-widgets';

describe('fillFraction', () => {
  it('is (value − minimum) / (maximum − minimum)', () => {
    expect(fillFraction(70, 0, 100, 0)).toBe(0.7);
    expect(fillFraction(100, 50, 150, 0)).toBe(0.5);
    expect(fillFraction(25, -50, 150, 0)).toBe(0.375);
  });

  it('is clamped to 0 below the minimum and to 1 above the maximum', () => {
    expect(fillFraction(-20, 0, 100, 0)).toBe(0);
    expect(fillFraction(0, 0, 100, 0)).toBe(0);
    expect(fillFraction(100, 0, 100, 0)).toBe(1);
    expect(fillFraction(150, 0, 100, 0)).toBe(1);
  });

  it('is inverted when the maximum is below the minimum', () => {
    expect(fillFraction(-25, 0, -100, 0)).toBe(0.25);
    expect(fillFraction(-100, 0, -100, 0)).toBe(1);
    expect(fillFraction(50, 0, -100, 0)).toBe(0);
    expect(fillFraction(-150, 0, -100, 0)).toBe(1);
    expect(fillFraction(80, 100, 0, 0)).toBe(0.2);
  });

  it('is 0, not NaN or Infinity, when the maximum equals the minimum', () => {
    expect(fillFraction(50, 50, 50, 0)).toBe(0);
    expect(fillFraction(80, 50, 50, 0)).toBe(0);
    expect(fillFraction(20, 50, 50, 0)).toBe(0);
    expect(fillFraction(80, 50, 50, 10)).toBe(0);
    expect(fillFraction(50, 50, 50, 10)).toBe(0);
  });

  it('rounds to whole steps, the half to the even step like .NET', () => {
    expect(fillFraction(72, 0, 100, 10)).toBe(0.7);
    expect(fillFraction(75, 0, 100, 10)).toBe(0.8);
    expect(fillFraction(50, 0, 100, 5)).toBe(0.4);
    expect(fillFraction(5, 0, 100, 10)).toBe(0);
    expect(fillFraction(15, 0, 100, 10)).toBe(0.2);
    expect(fillFraction(35, 0, 100, 10)).toBe(0.4);
    expect(fillFraction(25, 0, 100, 10)).toBe(0.2);
    expect(fillFraction(50, 0, 100, 1)).toBe(0);
    expect(fillFraction(51, 0, 100, 1)).toBe(1);
  });

  it('clamps and inverts before the steps', () => {
    expect(fillFraction(150, 0, 100, 10)).toBe(1);
    expect(fillFraction(-20, 0, 100, 10)).toBe(0);
    expect(fillFraction(-75, 0, -100, 10)).toBe(0.8);
    expect(fillFraction(-300, 0, -100, 10)).toBe(1);
    expect(fillFraction(100, 50, 150, 4)).toBe(0.5);
  });

  it('is not rounded with no steps', () => {
    expect(fillFraction(72, 0, 100, 0)).toBe(0.72);
    expect(fillFraction(72, 0, 100, -3)).toBe(0.72);
  });
});

describe('fillBox', () => {
  const box: Box = { left: 10, top: 20, width: 200, height: 100 };

  it('fills a horizontal gauge from the left, the middle or the right', () => {
    expect(fillBox(box, 'Horizontal', 'LeftOrBottom', 0.25)).toEqual({
      left: 10,
      top: 20,
      width: 50,
      height: 100,
    });
    expect(fillBox(box, 'Horizontal', 'Center', 0.25)).toEqual({
      left: 85,
      top: 20,
      width: 50,
      height: 100,
    });
    expect(fillBox(box, 'Horizontal', 'RightOrTop', 0.25)).toEqual({
      left: 160,
      top: 20,
      width: 50,
      height: 100,
    });
  });

  it('fills a vertical gauge from the bottom, the middle or the top', () => {
    expect(fillBox(box, 'Vertical', 'LeftOrBottom', 0.25)).toEqual({
      left: 10,
      top: 95,
      width: 200,
      height: 25,
    });
    expect(fillBox(box, 'Vertical', 'Center', 0.25)).toEqual({
      left: 10,
      top: 57.5,
      width: 200,
      height: 25,
    });
    expect(fillBox(box, 'Vertical', 'RightOrTop', 0.25)).toEqual({
      left: 10,
      top: 20,
      width: 200,
      height: 25,
    });
  });

  it('covers nothing at 0 and the whole box at 1, whatever the alignment', () => {
    for (const orientation of ['Horizontal', 'Vertical'] as const) {
      for (const alignment of ['LeftOrBottom', 'Center', 'RightOrTop'] as const) {
        expect(fillBox(box, orientation, alignment, 1)).toEqual(box);
        const empty = fillBox(box, orientation, alignment, 0);
        expect(orientation === 'Horizontal' ? empty.width : empty.height).toBe(0);
      }
    }
  });
});

// The distinct gauges of github.com/Blumlaut/simhub-dashes at commit 42aac46b (full hash in
// docs/format/package.md): the 44 gauges of the folders IC-7, UC-10 and Porsche 992 GT3 Cup hold
// these 15 combinations, as SimHub saved them (docs/format/simhub-item-model.md, LinearGaugeItem).
describe('fillFraction and fillBox against the PAW SimHub saved', () => {
  it.each([
    ['IC-7/IC-7.djson › Classic › ODO_PRESS', 6, 0, 100, 0, 0, 171, 33, 10],
    ['IC-7/IC-7.djson › IQC7 1 › LinearGaugeItem', 4, 0, 12, 50, 0, 1280, 720, 435],
    ['IC-7/IC-7.djson › Matrix 1 › LinearGaugeItem', 5300, 0, 10000, 100, 0, 1279, 124, 678],
    ['IC-7/IC-7.djson › Basic Race › LinearGaugeItem', 4, 0, 8, 0, 0, 1223, 27, 612],
    ['IC-7/HeroWidgets.djson › FUEL_GAUGE', 50, 0, 100, 10, 1, 54, 122, 61],
    ['IC-7/HeroWidgets.djson › ODO_GAUGE', 0, 0, 240, 10, 1, 54, 122, 0],
    ['IC-7/HeroWidgets.djson › BATT_GAUGE', 13.1, 9, 16, 10, 1, 54, 122, 73],
    ['IC-7/HeroWidgets.djson › THROT_GAUGE', 0, 0, 100, 10, 1, 54, 122, 0],
    ['IC-7/HeroWidgets.djson › AIRTEMP_GAUGE', 21, 0, 100, 10, 1, 54, 122, 24],
    ['IC-7/HeroWidgets.djson › WATER_GAUGE', 85, 0, 120, 10, 1, 54, 122, 85],
    ['IC-7/HeroWidgets.djson › GAUGE_BOTTOM', 0.3, 0, 1, 10, 1, 54, 60, 18],
    ['IC-7/HeroWidgets.djson › GAUGE', -0.3, 0, -1, 10, 1, 54, 60, 18],
    ['Porsche 992 GT3 Cup/BrakeBias.djson › LinearGaugeItem', 100, 0, 100, 0, 1, 150, 122, 122],
    ['Porsche 992 GT3 Cup/RightWidget.djson › GaugeRight', 2.5, 0, 2.5, 0, 0, 250, 104, 250],
    ['Porsche 992 GT3 Cup/RightWidget.djson › GaugeLeft', -2.5, 0, -2.5, 0, 0, 250, 104, 250],
  ])(
    '%s: the fill is as long as PAW, within 1 px',
    (_where, value, minimum, maximum, steps, orientation, width, height, paw) => {
      const vertical = orientation === 1;
      const fill = fillBox(
        { left: 0, top: 0, width, height },
        vertical ? 'Vertical' : 'Horizontal',
        'LeftOrBottom',
        fillFraction(value, minimum, maximum, steps),
      );
      expect(Math.abs((vertical ? fill.height : fill.width) - paw)).toBeLessThanOrEqual(1);
    },
  );
});

const GAUGE = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.LinearGaugeItem, SimHub.Plugins';
const FILL = [255, 203, 49, 255];
const ALTERNATE = [0, 128, 0, 255];
const TRACK = [58, 58, 58, 255];
const BLACK = [0, 0, 0, 255];
const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const BLUE = [0, 0, 255, 255];
const MAGENTA = [255, 0, 255, 255];
const WHITE = [255, 255, 255, 255];

// A 200 × 40 horizontal gauge at 10, 20 on a 300 × 200 screen; `vertical` below is 40 × 100.
const HORIZONTAL: Partial<LinearGaugeItemProps> = {};
const VERTICAL: Partial<LinearGaugeItemProps> = {
  GaugeOrientation: 1,
  Left: 20,
  Top: 20,
  Width: 40,
  Height: 100,
};

function gauge(name: string, props: Partial<LinearGaugeItemProps> = {}): Item {
  return {
    kind: 'LinearGaugeItem',
    props: {
      $type: GAUGE,
      Name: name,
      Visible: true,
      Left: 10,
      Top: 20,
      Width: 200,
      Height: 40,
      GaugeOrientation: 0,
      GaugeAlignment: 0,
      GaugeColor: '#FFFFCB31',
      AlternateGaugeColor: '#FF008000',
      UseAlternateStyle: false,
      Minimum: 0,
      Maximum: 100,
      Value: 70,
      Steps: 0,
      BackgroundColor: '#FF3A3A3A',
      ...props,
    },
  };
}

let images: ReadonlyMap<string, LoadedImage<Image>>;
beforeAll(async () => {
  // 4 × 2: the left half is red over green, the right half blue over transparent.
  const quads = await loadImage(
    readFileSync(new URL('./test-fixtures/image-4x2.png', import.meta.url)),
  );
  const solid = createCanvas(2, 2);
  const solidContext = solid.getContext('2d');
  solidContext.fillStyle = '#FF00FF';
  solidContext.fillRect(0, 0, 2, 2);
  images = new Map([
    ['quads', { bitmap: quads, size: { width: 4, height: 2 } }],
    ['magenta', { bitmap: await loadImage(solid.toBuffer('image/png')), size: null }],
  ]);
});

function render(items: Item[]) {
  const ctx = createCanvas(300, 200).getContext('2d');
  const fillRects = vi.spyOn(ctx, 'fillRect');
  const drawImage = vi.spyOn(ctx, 'drawImage');
  const { warnings } = renderScreen(
    ctx,
    { width: 300, height: 200 },
    { BaseWidth: 300, BaseHeight: 200, BackgroundColor: '#FF000000' },
    { BackgroundColor: '#FF000000', Items: items },
    {
      fonts: { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() },
      images,
      ...NO_WIDGETS,
      createSurface: createTestSurface,
    },
  );
  const pixel = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data];
  return {
    pixel,
    warnings,
    // After the dashboard's and the screen's background: the gauges' fills.
    fillRects: fillRects.mock.calls.slice(2),
    drawImage: drawImage.mock.calls,
  };
}

type Pixel = (x: number, y: number) => number[];

/** Every channel within 1 of `expected`: the canvas rounds a blend its own way. */
function expectNear(actual: number[], expected: number[]) {
  expect(actual).toHaveLength(4);
  actual.forEach((channel, i) => {
    expect(
      Math.abs(channel - (expected[i] ?? NaN)),
      `${actual.join()} vs ${expected.join()}`,
    ).toBeLessThanOrEqual(1);
  });
}

/**
 * Checks every pixel along the gauge's axis, from one before the box to one after it, at three
 * positions across it: `fill` is the filled range [from, to), inside the box the rest is the track,
 * and outside it is the screen.
 */
function expectFill(pixel: Pixel, box: Box, axis: 'x' | 'y', [from, to]: [number, number]) {
  const start = axis === 'x' ? box.left : box.top;
  const end = start + (axis === 'x' ? box.width : box.height);
  const across =
    axis === 'x'
      ? [box.top, box.top + box.height / 2, box.top + box.height - 1]
      : [box.left, box.left + box.width / 2, box.left + box.width - 1];
  for (let along = start - 1; along <= end; along++) {
    const expected =
      along < start || along >= end ? BLACK : along >= from && along < to ? FILL : TRACK;
    for (const offset of across) {
      const [x, y] = axis === 'x' ? [along, offset] : [offset, along];
      expect(pixel(x, y), `x ${String(x)}, y ${String(y)}`).toEqual(expected);
    }
  }
}

const HORIZONTAL_BOX: Box = { left: 10, top: 20, width: 200, height: 40 };
const VERTICAL_BOX: Box = { left: 20, top: 20, width: 40, height: 100 };

describe('LinearGaugeItem', () => {
  it.each([
    ['horizontal, LeftOrBottom', HORIZONTAL, 0, 'x', [10, 150]],
    ['horizontal, Center', HORIZONTAL, 1, 'x', [40, 180]],
    ['horizontal, RightOrTop', HORIZONTAL, 2, 'x', [70, 210]],
    ['vertical, LeftOrBottom', VERTICAL, 0, 'y', [50, 120]],
    ['vertical, Center', VERTICAL, 1, 'y', [35, 105]],
    ['vertical, RightOrTop', VERTICAL, 2, 'y', [20, 90]],
  ] as const)(
    'fills 70 of 0..100 of a %s gauge over its track, across the whole box',
    (_name, layout, alignment, axis, range) => {
      const { pixel, warnings } = render([gauge('g', { ...layout, GaugeAlignment: alignment })]);
      expectFill(pixel, layout === HORIZONTAL ? HORIZONTAL_BOX : VERTICAL_BOX, axis, [
        range[0],
        range[1],
      ]);
      expect(warnings).toEqual([]);
    },
  );

  it('fills the whole box for a value above the maximum, and nothing outside it', () => {
    const { pixel } = render([gauge('above', { Value: 150 })]);
    expectFill(pixel, HORIZONTAL_BOX, 'x', [10, 210]);
  });

  it('fills nothing for a value at or below the minimum', () => {
    for (const Value of [0, -20]) {
      const { pixel } = render([gauge('below', { Value })]);
      expectFill(pixel, HORIZONTAL_BOX, 'x', [10, 10]);
    }
  });

  it('fills the shifted range 50..150 to its middle at 100', () => {
    const { pixel } = render([gauge('shifted', { Minimum: 50, Maximum: 150, Value: 100 })]);
    expectFill(pixel, HORIZONTAL_BOX, 'x', [10, 110]);
  });

  it('fills an inverted range from the start of the gauge', () => {
    const { pixel } = render([gauge('inverted', { Minimum: 0, Maximum: -100, Value: -25 })]);
    expectFill(pixel, HORIZONTAL_BOX, 'x', [10, 60]);
  });

  it('fills nothing, and warns of nothing, when Maximum equals Minimum', () => {
    const { pixel, fillRects, warnings } = render([
      gauge('empty range', { Minimum: 50, Maximum: 50, Value: 80 }),
      gauge('empty range vertical', {
        ...VERTICAL,
        Left: 100,
        Minimum: 50,
        Maximum: 50,
        Value: 50,
      }),
    ]);
    expectFill(pixel, HORIZONTAL_BOX, 'x', [10, 10]);
    expect(fillRects).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it.each([
    [72, 10, 140],
    [75, 10, 160],
    [50, 5, 80],
  ])('rounds the fill of %s of 0..100 in %s steps to %s px', (Value, Steps, length) => {
    const { pixel } = render([gauge('steps', { Value, Steps })]);
    expectFill(pixel, HORIZONTAL_BOX, 'x', [10, 10 + length]);
  });

  it('rounds the steps of a vertical gauge, filling from the bottom', () => {
    // 50 of 0..100 in 5 steps is 2 steps: 40 of 100 px.
    const { pixel } = render([gauge('steps vertical', { ...VERTICAL, Value: 50, Steps: 5 })]);
    expectFill(pixel, VERTICAL_BOX, 'y', [80, 120]);
  });

  it('anchors the stepped fill by GaugeAlignment', () => {
    const { pixel } = render([gauge('steps right', { Value: 72, Steps: 10, GaugeAlignment: 2 })]);
    expectFill(pixel, HORIZONTAL_BOX, 'x', [70, 210]);
  });

  it('fills with AlternateGaugeColor, not GaugeColor, with UseAlternateStyle', () => {
    const { pixel } = render([
      gauge('alternate', { UseAlternateStyle: true }),
      gauge('normal', { Top: 100 }),
    ]);
    expect(pixel(149, 40)).toEqual(ALTERNATE);
    expect(pixel(150, 40)).toEqual(TRACK);
    expect(pixel(149, 120)).toEqual(FILL);
  });

  it('blends a translucent GaugeColor over the background', () => {
    const { pixel } = render([gauge('translucent', { GaugeColor: '#80FFCB31' })]);
    // 128/255 of #FFCB31 over #3A3A3A, at both ends of the fill.
    expectNear(pixel(10, 40), [157, 131, 54, 255]);
    expectNear(pixel(149, 40), [157, 131, 54, 255]);
    expect(pixel(150, 40)).toEqual(TRACK);
  });

  it('fades the fill with the item Opacity, a translucent colour included', () => {
    const { pixel } = render([
      gauge('half', { BackgroundColor: '#00FFFFFF', Opacity: 50 }),
      gauge('quarter', {
        BackgroundColor: '#00FFFFFF',
        Opacity: 50,
        GaugeColor: '#80FFCB31',
        Top: 100,
      }),
    ]);
    // Over the black screen: 50 % of #FFCB31, then 25 %.
    expectNear(pixel(10, 40), [128, 102, 25, 255]);
    expectNear(pixel(149, 40), [128, 102, 25, 255]);
    expect(pixel(150, 40)).toEqual(BLACK);
    expectNear(pixel(10, 120), [64, 51, 12, 255]);
    expectNear(pixel(149, 120), [64, 51, 12, 255]);
    expect(pixel(150, 120)).toEqual(BLACK);
  });

  it('measures the fill over the whole box, under the border', () => {
    const { pixel } = render([
      gauge('border', {
        BorderStyle: {
          BorderColor: '#FFFFFFFF',
          BorderTop: 2,
          BorderBottom: 2,
          BorderLeft: 2,
          BorderRight: 2,
        },
      }),
    ]);
    // The band hides the first 2 px of the fill; the fill still ends at 70 % of the whole box.
    expect(pixel(10, 40)).toEqual(WHITE);
    expect(pixel(11, 40)).toEqual(WHITE);
    expect(pixel(12, 40)).toEqual(FILL);
    expect(pixel(149, 40)).toEqual(FILL);
    expect(pixel(150, 40)).toEqual(TRACK);
    expect(pixel(60, 20)).toEqual(WHITE);
    expect(pixel(60, 21)).toEqual(WHITE);
    expect(pixel(60, 22)).toEqual(FILL);
  });

  it('clips the fill to a rounded corner', () => {
    const { pixel } = render([gauge('rounded', { BorderStyle: { RadiusTopLeft: 20 } })]);
    expect(pixel(11, 21)).toEqual(BLACK);
    expect(pixel(10, 59)).toEqual(FILL);
    expect(pixel(40, 21)).toEqual(FILL);
  });

  it('draws nothing for a hidden gauge', () => {
    const { pixel } = render([gauge('hidden', { Visible: false })]);
    expect(pixel(40, 40)).toEqual(BLACK);
  });

  describe('GaugeImage', () => {
    it('stretches the image over the whole box and shows it only where the gauge is filled', () => {
      const { pixel, drawImage, warnings } = render([
        gauge('image', { GaugeImage: 'quads', Value: 50 }),
      ]);
      expect(drawImage.map((call) => call.slice(1))).toEqual([[10, 20, 200, 40]]);
      // Each image pixel covers 50 × 20 px; the fill is [10, 110): the first two columns.
      expect(pixel(35, 30)).toEqual(RED);
      expect(pixel(85, 30)).toEqual(RED);
      expect(pixel(35, 50)).toEqual(GREEN);
      expect(pixel(85, 50)).toEqual(GREEN);
      // Past the fill, where the third and fourth columns (blue) would be, it is the track.
      expect(pixel(135, 30)).toEqual(TRACK);
      expect(pixel(185, 30)).toEqual(TRACK);
      expect(warnings).toEqual([]);
    });

    it('draws the part of the image under the fill from the other end with a RightOrTop gauge', () => {
      const { pixel } = render([
        gauge('image right', { GaugeImage: 'quads', Value: 50, GaugeAlignment: 2 }),
      ]);
      // The fill is [110, 210): the third and fourth columns, blue over transparent.
      expect(pixel(135, 30)).toEqual(BLUE);
      expect(pixel(185, 30)).toEqual(BLUE);
      expect(pixel(35, 30)).toEqual(TRACK);
      expect(pixel(85, 30)).toEqual(TRACK);
      // The transparent pixels show the gauge colour under the image.
      expect(pixel(135, 50)).toEqual(FILL);
      expect(pixel(185, 50)).toEqual(FILL);
    });

    it('clips the image to the fill on both edges, vertically too', () => {
      const { pixel } = render([
        gauge('image vertical', {
          ...VERTICAL,
          GaugeImage: 'magenta',
          Value: 70,
          GaugeAlignment: 1,
        }),
      ]);
      expectFill(
        (x, y) => {
          const color = pixel(x, y);
          return color.join() === MAGENTA.join() ? FILL : color;
        },
        VERTICAL_BOX,
        'y',
        [35, 105],
      );
      expect(pixel(40, 35)).toEqual(MAGENTA);
      expect(pixel(40, 104)).toEqual(MAGENTA);
    });

    it('draws no image for a gauge that is empty', () => {
      const { drawImage } = render([gauge('empty', { GaugeImage: 'quads', Value: 0 })]);
      expect(drawImage).toEqual([]);
    });

    it('draws the image under the item Opacity', () => {
      const { pixel } = render([
        gauge('faded', {
          GaugeImage: 'magenta',
          GaugeColor: '#00FFFFFF',
          Opacity: 50,
          BackgroundColor: '#00FFFFFF',
        }),
      ]);
      expectNear(pixel(10, 40), [128, 0, 128, 255]);
      expectNear(pixel(149, 40), [128, 0, 128, 255]);
      expect(pixel(150, 40)).toEqual(BLACK);
    });

    it('draws the colour fill with a warning when the image is not loaded', () => {
      const { pixel, drawImage, warnings } = render([gauge('lost', { GaugeImage: 'nowhere' })]);
      expect(drawImage).toEqual([]);
      expect(pixel(149, 40)).toEqual(FILL);
      expect(pixel(150, 40)).toEqual(TRACK);
      expect(warnings).toEqual([
        `LinearGaugeItem "lost" shows image "nowhere", which is not loaded (see the dashboard's warnings); its fill is drawn without it.`,
      ]);
    });

    it('draws the colour fill and no warning for an empty or absent GaugeImage', () => {
      const { pixel, drawImage, warnings } = render([
        gauge('empty name', { GaugeImage: '' }),
        gauge('no name', { Top: 100 }),
      ]);
      expect(drawImage).toEqual([]);
      expect(pixel(40, 40)).toEqual(FILL);
      expect(pixel(40, 120)).toEqual(FILL);
      expect(warnings).toEqual([]);
    });
  });

  describe('BackgroundImage', () => {
    it('stretches it over the whole box, under the fill', () => {
      const { pixel, drawImage, warnings } = render([
        gauge('under', { BackgroundImage: 'quads', Value: 25 }),
      ]);
      expect(drawImage.map((call) => call.slice(1))).toEqual([[10, 20, 200, 40]]);
      // The fill is [10, 60) and covers the image; past it the image shows.
      expect(pixel(35, 30)).toEqual(FILL);
      expect(pixel(85, 30)).toEqual(RED);
      expect(pixel(135, 30)).toEqual(BLUE);
      expect(warnings).toEqual([]);
    });

    it('draws it for an empty gauge, and for one that cannot be filled', () => {
      const { drawImage } = render([
        gauge('empty', { BackgroundImage: 'quads', Value: 0 }),
        gauge('outside enums', { BackgroundImage: 'quads', GaugeOrientation: 7, Top: 100 }),
      ]);
      expect(drawImage).toHaveLength(2);
    });

    it('takes "None" for no image, and warns about one that is not loaded', () => {
      const { drawImage, warnings } = render([
        gauge('none', { BackgroundImage: 'None', GaugeImage: 'None' }),
        gauge('lost', { BackgroundImage: 'nowhere', Top: 100 }),
      ]);
      expect(drawImage).toEqual([]);
      expect(warnings).toEqual([
        `LinearGaugeItem "lost" shows image "nowhere", which is not loaded (see the dashboard's warnings); it is drawn without it.`,
      ]);
    });
  });

  it('warns that AutoSize is not supported, and draws the gauge in its written box', () => {
    const { pixel, warnings } = render([
      gauge('auto', { AutoSize: true }),
      gauge('not auto', { AutoSize: false, Top: 100 }),
      gauge('unset', { Top: 150 }),
    ]);
    expect(warnings).toEqual([
      'LinearGaugeItem "auto" has AutoSize, which is not supported yet; it is drawn in its written box.',
    ]);
    expect(pixel(149, 40)).toEqual(FILL);
    expect(pixel(150, 40)).toEqual(TRACK);
  });

  describe('keys that are missing or invalid', () => {
    it.each([
      ['Value'],
      ['Minimum'],
      ['Maximum'],
      ['Steps'],
      ['GaugeOrientation'],
      ['GaugeAlignment'],
      ['UseAlternateStyle'],
      ['GaugeColor'],
    ] as const)('draws no fill, with a warning, without %s', (key) => {
      const { pixel, fillRects, warnings } = render([gauge('bare', { [key]: undefined })]);
      expectFill(pixel, HORIZONTAL_BOX, 'x', [10, 10]);
      expect(fillRects).toEqual([]);
      expect(warnings).toEqual([`LinearGaugeItem "bare" has no ${key}; no fill is drawn.`]);
    });

    it('names every missing key in one warning', () => {
      const { warnings } = render([gauge('bare', { Value: undefined, Steps: undefined })]);
      expect(warnings).toEqual(['LinearGaugeItem "bare" has no Value, Steps; no fill is drawn.']);
    });

    it('needs only the colour it draws with', () => {
      const alternate = render([gauge('alt', { UseAlternateStyle: true, GaugeColor: undefined })]);
      expect(alternate.pixel(40, 40)).toEqual(ALTERNATE);
      expect(alternate.warnings).toEqual([]);
      const normal = render([gauge('normal', { AlternateGaugeColor: undefined })]);
      expect(normal.pixel(40, 40)).toEqual(FILL);
      expect(normal.warnings).toEqual([]);
      const missing = render([
        gauge('missing', { UseAlternateStyle: true, AlternateGaugeColor: undefined }),
      ]);
      expect(missing.warnings).toEqual([
        'LinearGaugeItem "missing" has no AlternateGaugeColor; no fill is drawn.',
      ]);
    });

    it('draws no fill, with a warning, for an orientation, alignment or colour that is not valid', () => {
      const { pixel, fillRects, warnings } = render([
        gauge('orientation', { GaugeOrientation: 2 }),
        gauge('alignment', { GaugeAlignment: 3 }),
        gauge('negative', { GaugeAlignment: -1 }),
        gauge('colour', { GaugeColor: 'red' }),
      ]);
      expectFill(pixel, HORIZONTAL_BOX, 'x', [10, 10]);
      expect(fillRects).toEqual([]);
      expect(warnings).toEqual([
        'LinearGaugeItem "orientation" has GaugeOrientation 2, which is not 0 or 1; no fill is drawn.',
        'LinearGaugeItem "alignment" has GaugeAlignment 3, which is not 0, 1 or 2; no fill is drawn.',
        'LinearGaugeItem "negative" has GaugeAlignment -1, which is not 0, 1 or 2; no fill is drawn.',
        'LinearGaugeItem "colour" has an invalid GaugeColor "red"; no fill is drawn.',
      ]);
    });
  });
});
