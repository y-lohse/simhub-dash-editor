import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import { describe, expect, it, vi } from 'vitest';
import type {
  Dashboard,
  EllipseItemProps,
  GroupItemProps,
  Item,
  JsonObject,
  LayerProps,
  RectangleItemProps,
  Screen,
} from '../model/dashboard';
import { drawScreen } from './draw-screen';
import { rotationAboutCentre } from './geometry';
import type { SharedProperties } from './item-properties';
import { baseSize, renderScreen } from './render-screen';
import { createTestSurface } from './test-fixtures/create-test-surface';
import { NO_WIDGETS } from './test-fixtures/no-widgets';

const base = { width: 200, height: 100 };
const dashboard: Dashboard = { BaseWidth: 200, BaseHeight: 100, BackgroundColor: '#FF000000' };
const NO_ASSETS = {
  fonts: { families: new Map(), lineMetrics: new Map() },
  images: new Map(),
  ...NO_WIDGETS,
};
const MAGENTA = [255, 0, 255, 255];
const BLACK = [0, 0, 0, 255];

const DIAL_GAUGE =
  'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.DialGaugeItem, SimHub.Plugins';

/** An item the renderer has no drawing for, so it is always a placeholder. */
function placeholder(name: string, overrides: Partial<SharedProperties> = {}): Item {
  const raw: Record<string, string | number | boolean | undefined> = {
    $type: DIAL_GAUGE,
    Name: name,
    Visible: true,
    Left: 10,
    Top: 20,
    Width: 30,
    Height: 40,
    ...overrides,
  };
  const props: JsonObject = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value !== undefined) props[key] = value;
  }
  return { kind: 'Opaque', props };
}

function rectangle(name: string, props: Partial<RectangleItemProps> = {}): Item {
  return {
    kind: 'RectangleItem',
    props: {
      $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.RectangleItem, SimHub.Plugins',
      Name: name,
      Visible: true,
      Left: 10,
      Top: 20,
      Width: 30,
      Height: 40,
      ...props,
    },
  };
}

function ellipse(name: string, props: Partial<EllipseItemProps> = {}): Item {
  return {
    kind: 'EllipseItem',
    props: {
      $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.EllipseItem, SimHub.Plugins',
      Name: name,
      Visible: true,
      Left: 10,
      Top: 20,
      Width: 30,
      Height: 40,
      ...props,
    },
  };
}

function layer(name: string, childrens: Item[], props: Partial<LayerProps> = {}): Item {
  return {
    kind: 'Layer',
    props: {
      $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.Layer, SimHub.Plugins',
      Name: name,
      Visible: true,
      Childrens: childrens,
      ...props,
    },
  };
}

function groupItem(name: string, childrens: Item[], props: Partial<GroupItemProps> = {}): Item {
  return {
    kind: 'GroupItem',
    props: {
      $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.GroupItem, SimHub.Plugins',
      Name: name,
      Visible: true,
      Left: 20,
      Top: 10,
      Width: 100,
      Height: 50,
      Childrens: childrens,
      ...props,
    },
  };
}

function opaque(props: JsonObject): Item {
  return { kind: 'Opaque', props };
}

interface DrawCall {
  op: 'clearRect' | 'fillRect' | 'strokeRect' | 'fillText';
  args: (string | number)[];
  globalAlpha: number;
  transform: number[];
}

/** Records the drawing calls on a real context, with the state each was made in, and still draws. */
function recordCalls(ctx: SKRSContext2D): DrawCall[] {
  const calls: DrawCall[] = [];
  const record = (op: DrawCall['op'], args: (string | number)[]) => {
    const m = ctx.getTransform();
    calls.push({
      op,
      args,
      globalAlpha: ctx.globalAlpha,
      transform: [m.a, m.b, m.c, m.d, m.e, m.f],
    });
  };
  const clearRect = ctx.clearRect.bind(ctx);
  const fillRect = ctx.fillRect.bind(ctx);
  const strokeRect = ctx.strokeRect.bind(ctx);
  const fillText = ctx.fillText.bind(ctx);
  vi.spyOn(ctx, 'clearRect').mockImplementation((x, y, w, h) => {
    record('clearRect', [x, y, w, h]);
    clearRect(x, y, w, h);
  });
  vi.spyOn(ctx, 'fillRect').mockImplementation((x, y, w, h) => {
    record('fillRect', [x, y, w, h]);
    fillRect(x, y, w, h);
  });
  vi.spyOn(ctx, 'strokeRect').mockImplementation((x, y, w, h) => {
    record('strokeRect', [x, y, w, h]);
    strokeRect(x, y, w, h);
  });
  vi.spyOn(ctx, 'fillText').mockImplementation((text, x, y) => {
    record('fillText', [text, x, y]);
    fillText(text, x, y);
  });
  return calls;
}

function pixelReader(ctx: SKRSContext2D) {
  return (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data];
}

function render(items: Item[], screen: Screen = { BackgroundColor: '#FF000000' }, scale = 1) {
  const ctx = createCanvas(base.width * scale, base.height * scale).getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const calls = recordCalls(ctx);
  const createSurface = vi.fn(createTestSurface);
  const result = renderScreen(
    ctx,
    base,
    dashboard,
    { ...screen, Items: items },
    {
      ...NO_ASSETS,
      createSurface,
    },
  );
  const pixel = (x: number, y: number) => pixelReader(ctx)(x * scale, y * scale);
  return { calls, warnings: result.warnings, pixel, createSurface };
}

const outlines = (calls: DrawCall[]) => calls.filter((call) => call.op === 'strokeRect');
const labels = (calls: DrawCall[]) =>
  calls.filter((call) => call.op === 'fillText').map((call) => call.args[0]);
const IDENTITY = [1, 0, 0, 1, 0, 0];

function expectMatrix(actual: number[] | undefined, expected: number[]) {
  expect(actual).toHaveLength(6);
  expected.forEach((value, index) => {
    expect(actual?.[index]).toBeCloseTo(value, 5);
  });
}

/** Whether anything but the black background is painted in the area (base pixels, inclusive). */
function paintedIn(
  pixel: (x: number, y: number) => number[],
  area: { x0: number; y0: number; x1: number; y1: number },
): boolean {
  for (let y = area.y0; y <= area.y1; y++) {
    for (let x = area.x0; x <= area.x1; x++) {
      if (pixel(x, y).some((channel, index) => channel !== BLACK[index])) return true;
    }
  }
  return false;
}

describe('renderScreen', () => {
  it('clears, then paints the dashboard background, then the screen background', () => {
    const { calls, warnings, pixel } = render([], { BackgroundColor: '#80FF0000' });
    expect(calls.map((call) => [call.op, ...call.args])).toEqual([
      ['clearRect', 0, 0, 200, 100],
      ['fillRect', 0, 0, 200, 100],
      ['fillRect', 0, 0, 200, 100],
    ]);
    // Half-transparent red over opaque black.
    expect(pixel(0, 0)).toEqual([128, 0, 0, 255]);
    expect(pixel(199, 99)).toEqual([128, 0, 0, 255]);
    expect(warnings).toEqual([]);
  });

  it('warns about a missing or invalid background colour and paints none', () => {
    const ctx = createCanvas(base.width, base.height).getContext('2d');
    const result = renderScreen(
      ctx,
      base,
      { BaseWidth: 200, BaseHeight: 100 },
      { BackgroundColor: 'red', Items: [] },
      NO_ASSETS,
    );
    expect(pixelReader(ctx)(100, 50)).toEqual([0, 0, 0, 0]);
    expect(result.warnings).toEqual([
      'The dashboard has no BackgroundColor; none is painted.',
      'The screen has an invalid BackgroundColor "red"; none is painted.',
    ]);
  });

  it('warns about a screen background image it does not have, but not about None', () => {
    expect(render([], { BackgroundColor: '#FF000000', Background: 'matrix1' }).warnings).toEqual([
      'The screen\'s background image "matrix1" (Background) is not loaded (see the dashboard\'s warnings); it is not drawn.',
    ]);
    expect(render([], { BackgroundColor: '#FF000000', Background: 'None' }).warnings).toEqual([]);
  });

  it('draws items in file order, later items on top, as labelled placeholders', () => {
    const { calls, pixel } = render([
      placeholder('back', { Left: 0, Top: 0, Width: 200, Height: 100 }),
      placeholder('front', { Left: 10, Top: 20, Width: 30, Height: 40 }),
    ]);
    expect(outlines(calls).map((call) => call.args)).toEqual([
      [0.5, 0.5, 199, 99],
      [10.5, 20.5, 29, 39],
    ]);
    expect(labels(calls)).toEqual(['DialGaugeItem', 'DialGaugeItem']);
    // The outline covers exactly the box's edge pixels.
    expect(pixel(10, 40)).toEqual(MAGENTA);
    expect(pixel(39, 40)).toEqual(MAGENTA);
    expect(pixel(9, 40)).toEqual(BLACK);
    expect(pixel(40, 40)).toEqual(BLACK);
  });

  it('skips items with Visible false, including whole layers', () => {
    const { calls, warnings } = render([
      placeholder('hidden', { Visible: false }),
      layer('hidden layer', [placeholder('child')], { Visible: false }),
    ]);
    expect(outlines(calls)).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it('draws an item without Visible and warns, since the default is unknown', () => {
    const { calls, warnings } = render([placeholder('no visible', { Visible: undefined })]);
    expect(outlines(calls)).toHaveLength(1);
    expect(warnings).toEqual([
      'DialGaugeItem "no visible" has no Visible; it is drawn as visible.',
    ]);
  });

  it('applies Opacity as a percentage, 100 when absent, clamped to 0–100', () => {
    const { calls, pixel } = render([
      placeholder('default'),
      placeholder('half', { Left: 50, Opacity: 50 }),
      placeholder('over', { Left: 90, Opacity: 150 }),
      placeholder('under', { Left: 130, Opacity: -20 }),
    ]);
    expect(outlines(calls).map((call) => call.globalAlpha)).toEqual([1, 1]);
    expect(pixel(10, 40)).toEqual(MAGENTA);
    expect(pixel(90, 40)).toEqual(MAGENTA);
    expect(pixel(130, 40)).toEqual(BLACK);
    // Magenta at half opacity over black.
    expect(pixel(50, 40)).toEqual([128, 0, 128, 255]);
  });

  it('rotates about the item centre, and only when Rotation is not 0', () => {
    const { calls, pixel } = render([
      placeholder('turned', { Left: 100, Top: 10, Width: 60, Height: 20, Rotation: 90 }),
      placeholder('straight', { Rotation: 0 }),
      placeholder('absent'),
    ]);
    const m = rotationAboutCentre({ left: 100, top: 10, width: 60, height: 20 }, 90);
    const [turned, straight, absent] = outlines(calls);
    expectMatrix(turned?.transform, [m.a, m.b, m.c, m.d, m.e, m.f]);
    expect(straight?.transform).toEqual(IDENTITY);
    expect(absent?.transform).toEqual(IDENTITY);
    // Turned about its centre (130, 20), the 60 × 20 box becomes 20 × 60: x 120–139, y −10–49.
    expect(pixel(120, 40)).toEqual(MAGENTA);
    expect(pixel(139, 40)).toEqual(MAGENTA);
    expect(pixel(100, 29)).toEqual(BLACK);
  });

  it('restores the state after each item', () => {
    const { calls } = render([placeholder('a', { Opacity: 50, Rotation: 45 }), placeholder('b')]);
    const [second] = outlines(calls);
    expect(second?.globalAlpha).toBe(1);
    expect(second?.transform).toEqual(IDENTITY);
  });

  it('does not draw an item lacking box keys, and says which', () => {
    const { calls, warnings } = render([
      placeholder('no box', { Left: undefined, Height: undefined }),
    ]);
    expect(outlines(calls)).toEqual([]);
    expect(warnings).toEqual(['DialGaugeItem "no box" is not drawn: it has no Left, Height.']);
  });

  it('keeps the label inside the box', () => {
    const { pixel } = render([placeholder('tiny', { Left: 50, Top: 50, Width: 8, Height: 8 })]);
    expect(paintedIn(pixel, { x0: 51, y0: 51, x1: 56, y1: 56 })).toBe(true);
    expect(paintedIn(pixel, { x0: 58, y0: 40, x1: 199, y1: 99 })).toBe(false);
  });

  it('keeps the outline of a narrow faded placeholder at device resolution', () => {
    const { pixel } = render([placeholder('thin', { Width: 0.5, Opacity: 50 })], undefined, 2);
    expect(pixel(9.5, 40)).toEqual(BLACK);
    expect(pixel(10, 40)).toEqual([128, 0, 128, 255]);
    expect(pixel(10.5, 40)).toEqual([128, 0, 128, 255]);
    expect(pixel(11, 40)).toEqual(BLACK);
  });

  it('moves the label on screen when the box starts above or left of it', () => {
    const { calls, pixel } = render([
      placeholder('off', { Left: -50, Top: -40, Width: 150, Height: 100 }),
    ]);
    expect(calls.filter((call) => call.op === 'fillText').map((call) => call.args)).toEqual([
      ['DialGaugeItem', 3, 3],
    ]);
    // Inside the outline, which runs along x = 99 and y = 59.
    expect(paintedIn(pixel, { x0: 1, y0: 1, x1: 98, y1: 20 })).toBe(true);
  });

  it("draws a layer's visible items at their own coordinates, nested layers included", () => {
    const { calls, warnings, pixel } = render([
      layer('outer', [
        placeholder('a', { Left: 10, Top: 20, Width: 30, Height: 40 }),
        layer('inner', [placeholder('b', { Left: 100, Top: 5, Width: 50, Height: 10 })]),
        placeholder('hidden', { Left: 0, Top: 0, Width: 200, Height: 100, Visible: false }),
        layer('hidden inner', [placeholder('c', { Left: 160, Top: 60, Width: 20, Height: 20 })], {
          Visible: false,
        }),
      ]),
      layer('empty', []),
      layer('no Childrens', [], { Childrens: undefined }),
    ]);
    // Only the items: a layer has no box, so nothing marks the layer itself.
    expect(outlines(calls).map((call) => call.args)).toEqual([
      [10.5, 20.5, 29, 39],
      [100.5, 5.5, 49, 9],
    ]);
    expect(labels(calls)).toEqual(['DialGaugeItem', 'DialGaugeItem']);
    expect(outlines(calls).map((call) => call.transform)).toEqual([IDENTITY, IDENTITY]);
    expect(pixel(10, 40)).toEqual(MAGENTA);
    expect(pixel(100, 10)).toEqual(MAGENTA);
    expect(paintedIn(pixel, { x0: 160, y0: 60, x1: 179, y1: 79 })).toBe(false);
    expect(warnings).toEqual([]);
  });

  it("does not turn a layer's items by the layer's Rotation, and says so", () => {
    const turned = { Left: 100, Top: 10, Width: 60, Height: 20, Rotation: 90 };
    const { calls, warnings } = render([
      layer('turned layer', [placeholder('straight'), placeholder('turned', turned)], {
        Rotation: 30,
      }),
    ]);
    const m = rotationAboutCentre({ left: 100, top: 10, width: 60, height: 20 }, 90);
    const [straight, own] = outlines(calls);
    expect(straight?.transform).toEqual(IDENTITY);
    expectMatrix(own?.transform, [m.a, m.b, m.c, m.d, m.e, m.f]);
    expect(warnings).toEqual([
      'Layer "turned layer" has Rotation 30, which SimHub ignores on layers.',
    ]);
  });

  it('restores the state after a layer', () => {
    const { calls } = render([
      layer('faded', [placeholder('in')], { Opacity: 20 }),
      placeholder('out'),
    ]);
    expect(outlines(calls).map((call) => call.globalAlpha)).toEqual([1]);
  });

  it("draws a group's background, then its items relative to it and clipped to its box", () => {
    const { calls, warnings, pixel } = render([
      groupItem(
        'g',
        [
          placeholder('inside', { Left: 5, Top: 5, Width: 20, Height: 10 }),
          placeholder('past the edge', { Left: 90, Top: 40, Width: 30, Height: 20 }),
        ],
        { BackgroundColor: '#FF0000FF' },
      ),
    ]);
    expect(labels(calls)).toEqual(['DialGaugeItem', 'DialGaugeItem']);
    expect(outlines(calls).map((call) => call.args)).toEqual([
      [5.5, 5.5, 19, 9],
      [90.5, 40.5, 29, 19],
    ]);
    expect(outlines(calls).map((call) => call.transform)).toEqual([
      [1, 0, 0, 1, 20, 10],
      [1, 0, 0, 1, 20, 10],
    ]);
    // The second item's outline, cut at the group's right (x 120) and bottom (y 60) edges.
    expect(pixel(110, 55)).toEqual(MAGENTA);
    expect(paintedIn(pixel, { x0: 120, y0: 50, x1: 145, y1: 75 })).toBe(false);
    expect(paintedIn(pixel, { x0: 110, y0: 60, x1: 145, y1: 75 })).toBe(false);
    expect(pixel(60, 30)).toEqual([0, 0, 255, 255]);
    expect(warnings).toEqual([]);
  });

  it('places items by the group layout, skipping hidden items and layers', () => {
    // With box keys, so only the Layer check keeps it out of the stack.
    const layerWithBox = { Name: 'layer', Left: 0, Top: 0, Width: 20, Height: 30 };
    const { calls, warnings } = render([
      groupItem(
        'stack',
        [
          placeholder('a', { Left: 0, Top: 0, Width: 20, Height: 10 }),
          placeholder('hidden', { Left: 0, Top: 0, Width: 20, Height: 30, Visible: false }),
          layer(
            'layer',
            [placeholder('in layer', { Left: 70, Top: 30, Width: 10, Height: 10 })],
            layerWithBox,
          ),
          placeholder('b', { Left: 0, Top: 0, Width: 40, Height: 15 }),
        ],
        { ChildsPositioning: 1, ChildsPositioningAlignment: 1, ChildAlignmentHorizontal: 3 },
      ),
    ]);
    // Stack 25 high from 12.5 (outlines half a pixel in); right-aligned in 100. The layer's item
    // keeps its own place.
    expect(outlines(calls).map((call) => call.args)).toEqual([
      [80.5, 13, 19, 9],
      [70.5, 30.5, 9, 9],
      [60.5, 23, 39, 14],
    ]);
    // Skipped on purpose, so not reported as left out.
    expect(warnings).toEqual([]);
  });

  it('stretches items over the group, and does not draw one without a box', () => {
    const { calls, warnings } = render([
      groupItem(
        'stretch, item without a box',
        [placeholder('no size', { Width: undefined, Height: undefined })],
        { ChildsPositioning: 3 },
      ),
      groupItem('stretch', [placeholder('sized')], { ChildsPositioning: 3 }),
    ]);
    expect(outlines(calls).map((call) => call.args)).toEqual([[0.5, 0.5, 99, 49]]);
    expect(warnings).toEqual(['DialGaugeItem "no size" is not drawn: it has no Width, Height.']);
  });

  it('warns when a stacked group leaves out an item without a box', () => {
    const noBox = placeholder('no size', { Width: undefined, Height: undefined });
    const { calls, warnings } = render([
      groupItem(
        'vertical',
        [
          noBox,
          placeholder('hidden, no size', { Width: undefined, Height: undefined, Visible: false }),
          placeholder('a', { Left: 0, Top: 0 }),
        ],
        { ChildsPositioning: 1 },
      ),
      groupItem('horizontal', [noBox], { ChildsPositioning: 2 }),
      groupItem('absolute', [noBox], { ChildsPositioning: 0 }),
    ]);
    expect(outlines(calls).map((call) => call.args)).toEqual([[0.5, 0.5, 29, 39]]);
    const notDrawn = 'DialGaugeItem "no size" is not drawn: it has no Width, Height.';
    const stacked = (name: string) =>
      `GroupItem "${name}" stacks its items, but DialGaugeItem "no size" has no box and is left out, so its other items may be placed differently from SimHub.`;
    expect(warnings).toEqual([
      stacked('vertical'),
      notDrawn,
      stacked('horizontal'),
      notDrawn,
      notDrawn,
    ]);
  });

  it('clips items to a rounded border and draws the border over them', () => {
    const { pixel } = render([
      groupItem(
        'rounded',
        [
          rectangle('corner', {
            Left: 0,
            Top: 0,
            Width: 60,
            Height: 40,
            BackgroundColor: '#FFFF0000',
          }),
        ],
        {
          BorderStyle: {
            BorderColor: '#FF00FF00',
            BorderTop: 4,
            BorderBottom: 4,
            BorderLeft: 4,
            BorderRight: 4,
            RadiusTopLeft: 16,
            RadiusTopRight: 16,
            RadiusBottomLeft: 16,
            RadiusBottomRight: 16,
          },
        },
      ),
    ]);
    // Outside the rounded corner, then the band over the item, then the item's inside.
    expect(pixel(21, 11)).toEqual(BLACK);
    expect(pixel(22, 35)).toEqual([0, 255, 0, 255]);
    expect(pixel(40, 35)).toEqual([255, 0, 0, 255]);
  });

  it('draws an item of a type the model does not know as a placeholder named after its $type', () => {
    const dialGauge = {
      $type: DIAL_GAUGE,
      Visible: true,
      Left: 1,
      Top: 2,
      Width: 3,
      Height: 4,
    };
    const { calls, warnings } = render([
      opaque(dialGauge),
      opaque({ ...dialGauge, Visible: false }),
      opaque({ ...dialGauge, $type: 'Some.Other.Type, Somewhere' }),
      opaque({ Visible: true, Left: '1', Top: 2, Width: 3, Height: 4 }),
    ]);
    expect(labels(calls)).toEqual(['DialGaugeItem', 'Some.Other.Type, Somewhere']);
    expect(warnings).toEqual(['Item without $type (unnamed) is not drawn: it has no Left.']);
  });

  it("draws a placeholder item's background and border under its label, rotated with it", () => {
    const gradient: Item = {
      kind: 'GradientItem',
      props: {
        $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.GradientItem, SimHub.Plugins',
        Name: 'boxed',
        Visible: true,
        Left: 100,
        Top: 10,
        Width: 60,
        Height: 20,
        Rotation: 90,
        BackgroundColor: '#FF0000FF',
        BorderStyle: { BorderColor: '#FFFF0000', BorderTop: 3 },
      },
    };
    const { calls, pixel, warnings } = render([gradient]);
    expect(labels(calls)).toEqual(['GradientItem']);
    // Turned about (130, 20): the top side is now on the right, x 137–139.
    expect(pixel(138, 40)).toEqual([255, 0, 0, 255]);
    expect(pixel(130, 45)).toEqual([0, 0, 255, 255]);
    expect(warnings).toEqual([
      'GradientItem "boxed" has an unsupported Color: missing or invalid brush.',
    ]);
  });

  it("draws a RectangleItem's background and border, rotated with it, and no placeholder", () => {
    const { calls, pixel, warnings } = render([
      rectangle('boxed', {
        Left: 100,
        Top: 10,
        Width: 60,
        Height: 20,
        Rotation: 90,
        BackgroundColor: '#FF0000FF',
        BorderStyle: { BorderColor: '#FFFF0000', BorderTop: 3 },
      }),
    ]);
    expect(outlines(calls)).toEqual([]);
    expect(labels(calls)).toEqual([]);
    // Turned about (130, 20): the top side is now on the right, x 137–139.
    expect(pixel(138, 40)).toEqual([255, 0, 0, 255]);
    expect(pixel(130, 45)).toEqual([0, 0, 255, 255]);
    expect(warnings).toEqual([]);
  });

  it("paints a RectangleItem's background over the whole box, under the border, and nothing outside", () => {
    const { pixel, warnings } = render([
      rectangle('framed', {
        Left: 20,
        Top: 10,
        Width: 40,
        Height: 30,
        BackgroundColor: '#FF0000FF',
        BorderStyle: { BorderColor: '#FFFF0000', BorderLeft: 4, BorderTop: 2 },
      }),
    ]);
    expect(pixel(20, 25)).toEqual([255, 0, 0, 255]);
    expect(pixel(23, 25)).toEqual([255, 0, 0, 255]);
    expect(pixel(24, 25)).toEqual([0, 0, 255, 255]);
    expect(pixel(40, 10)).toEqual([255, 0, 0, 255]);
    expect(pixel(40, 11)).toEqual([255, 0, 0, 255]);
    expect(pixel(40, 12)).toEqual([0, 0, 255, 255]);
    expect(pixel(59, 39)).toEqual([0, 0, 255, 255]);
    expect(pixel(19, 25)).toEqual(BLACK);
    expect(pixel(60, 25)).toEqual(BLACK);
    expect(pixel(40, 40)).toEqual(BLACK);
    expect(warnings).toEqual([]);
  });

  it('draws a RectangleItem with all radii at half its height as a pill', () => {
    const radii = {
      RadiusTopLeft: 20,
      RadiusTopRight: 20,
      RadiusBottomRight: 20,
      RadiusBottomLeft: 20,
    };
    const { pixel } = render([
      rectangle('pill', {
        Left: 10,
        Top: 10,
        Width: 100,
        Height: 40,
        BackgroundColor: '#FF00FF00',
        BorderStyle: radii,
      }),
    ]);
    const GREEN = [0, 255, 0, 255];
    // The ends are half circles of radius 20 about (30, 30) and (90, 30).
    expect(pixel(60, 10)).toEqual(GREEN);
    expect(pixel(11, 30)).toEqual(GREEN);
    expect(pixel(10, 10)).toEqual(BLACK);
    expect(pixel(12, 14)).toEqual(BLACK);
    expect(pixel(109, 49)).toEqual(BLACK);
  });

  it('draws a RectangleItem with a transparent background and a border as the border only', () => {
    const { pixel } = render([
      rectangle('outline', {
        BackgroundColor: '#00FFFFFF',
        BorderStyle: {
          BorderColor: '#FFFFFFFF',
          BorderLeft: 2,
          BorderTop: 2,
          BorderRight: 2,
          BorderBottom: 2,
        },
      }),
    ]);
    expect(pixel(10, 40)).toEqual([255, 255, 255, 255]);
    expect(pixel(25, 20)).toEqual([255, 255, 255, 255]);
    expect(pixel(25, 40)).toEqual(BLACK);
  });

  it('fades a RectangleItem with its Opacity and draws it in file order', () => {
    const { pixel } = render([
      rectangle('back', { Left: 0, Top: 0, Width: 60, Height: 60, BackgroundColor: '#FFFE0000' }),
      rectangle('front', {
        Left: 30,
        Top: 30,
        Width: 60,
        Height: 60,
        Opacity: 50,
        BackgroundColor: '#FF0000FE',
      }),
    ]);
    expect(pixel(10, 10)).toEqual([254, 0, 0, 255]);
    const [red, green, blue, alpha] = pixel(40, 40);
    expect(Math.abs((red ?? 0) - 127)).toBeLessThanOrEqual(1);
    expect([green, blue, alpha]).toEqual([0, 127, 255]);
    expect(pixel(80, 80)).toEqual([0, 0, 127, 255]);
  });

  it("does not read an unknown item's BackgroundColor", () => {
    const { pixel } = render([
      opaque({
        $type: DIAL_GAUGE,
        Visible: true,
        Left: 10,
        Top: 10,
        Width: 50,
        Height: 50,
        BackgroundColor: '#FF0000FF',
      }),
    ]);
    expect(pixel(30, 45)).toEqual(BLACK);
  });
});

describe('drawScreen', () => {
  const screen: Screen = {
    BackgroundColor: '#FF000000',
    Items: [placeholder('bottom right', { Left: 150, Top: 50, Width: 50, Height: 50 })],
  };

  it('scales the base area to the whole backing store', () => {
    const canvas = createCanvas(1, 1);
    const result = drawScreen(canvas, dashboard, screen, NO_ASSETS, 3);
    expect([canvas.width, canvas.height]).toEqual([600, 300]);
    const pixel = pixelReader(canvas.getContext('2d'));
    // The base area's far corner is the outline's corner: base pixel (199, 99), device 597–599.
    expect(pixel(599, 299)).toEqual(MAGENTA);
    expect(pixel(597, 297)).toEqual(MAGENTA);
    expect(pixel(596, 280)).toEqual(BLACK);
    expect(pixel(0, 0)).toEqual(BLACK);
    expect(result.warnings).toEqual([]);
  });

  it('draws nothing and says why without a base size', () => {
    const canvas = createCanvas(10, 10);
    expect(drawScreen(canvas, {}, screen, NO_ASSETS, 1).warnings).toEqual([
      'The dashboard has no valid BaseWidth and BaseHeight; nothing is drawn.',
    ]);
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
  });
});

describe('baseSize', () => {
  it('is the base resolution', () => {
    expect(baseSize({ BaseWidth: 1024, BaseHeight: 768 })).toEqual({ width: 1024, height: 768 });
  });

  it('is null when missing or not positive', () => {
    expect(baseSize({ BaseWidth: 1024 })).toBeNull();
    expect(baseSize({ BaseWidth: 0, BaseHeight: 768 })).toBeNull();
  });
});

describe('renderScreen: EllipseItem', () => {
  const RED = [255, 0, 0, 255];
  const BLUE = [0, 0, 255, 255];
  const WHITE = [255, 255, 255, 255];
  const painted = (props: Partial<EllipseItemProps> = {}) =>
    ellipse('e', {
      Left: 20,
      Top: 20,
      Width: 60,
      Height: 60,
      FillColor: '#FFFF0000',
      EllipseColor: '#FFFFFFFF',
      EllipseThickness: 0,
      ...props,
    });

  it('fills an ellipse that touches the middle of each side of its box, and draws no placeholder', () => {
    const { calls, pixel, warnings } = render([painted()]);
    expect(outlines(calls)).toEqual([]);
    expect(labels(calls)).toEqual([]);
    // Centre (50, 50), radius 30. A thickness of 0 draws no stroke, so the fill stays unmixed.
    expect(pixel(50, 50)).toEqual(RED);
    expect(pixel(77, 50)).toEqual(RED);
    expect(pixel(23, 50)).toEqual(RED);
    expect(pixel(50, 23)).toEqual(RED);
    expect(pixel(50, 76)).toEqual(RED);
    // The corners of the box are 42 from the centre.
    expect(pixel(21, 21)).toEqual(BLACK);
    expect(pixel(78, 78)).toEqual(BLACK);
    expect(pixel(80, 50)).toEqual(BLACK);
    expect(warnings).toEqual([]);
  });

  it('fits the ellipse to a box that is not square', () => {
    const { pixel } = render([painted({ Left: 10, Top: 10, Width: 180, Height: 80 })]);
    expect(pixel(100, 50)).toEqual(RED);
    expect(pixel(12, 50)).toEqual(RED);
    expect(pixel(187, 50)).toEqual(RED);
    expect(pixel(100, 12)).toEqual(RED);
    expect(pixel(100, 87)).toEqual(RED);
    // (30, 12) is outside: ((30.5 − 100) / 90)² + ((12.5 − 50) / 40)² is about 1.47.
    expect(pixel(30, 12)).toEqual(BLACK);
  });

  it('strokes inside the box: thickness 10 on a 60 box spans radius 20 to 30', () => {
    const { pixel } = render([painted({ EllipseThickness: 10 })]);
    // Centre (50, 50): the stroke is the ring from radius 20 to 30, and the pixels below lie wholly in it, inside it or outside it.
    expect(pixel(50, 22)).toEqual(WHITE);
    expect(pixel(50, 28)).toEqual(WHITE);
    expect(pixel(22, 50)).toEqual(WHITE);
    expect(pixel(77, 50)).toEqual(WHITE);
    expect(pixel(50, 31)).toEqual(RED);
    expect(pixel(50, 50)).toEqual(RED);
    expect(pixel(50, 19)).toEqual(BLACK);
    expect(pixel(80, 50)).toEqual(BLACK);
    // The inner edge along the x axis, which an ellipse not inset horizontally would put at radius 25.
    expect(pixel(74, 50)).toEqual(WHITE);
    expect(pixel(26, 50)).toEqual(WHITE);
    expect(pixel(68, 50)).toEqual(RED);
    expect(pixel(31, 50)).toEqual(RED);
  });

  it('strokes a band when only one axis collapses, as the canvas strokes a flat ellipse', () => {
    // Box 20–180 × 20–60, thickness 50: the ellipse is 110 wide (x 45–155) and flat.
    const { pixel } = render([
      painted({ Left: 20, Top: 20, Width: 160, Height: 40, EllipseThickness: 50 }),
    ]);
    expect(pixel(100, 40)).toEqual(WHITE);
    expect(pixel(46, 40)).toEqual(WHITE);
    expect(pixel(153, 40)).toEqual(WHITE);
    expect(pixel(100, 21)).toEqual(WHITE);
    expect(pixel(100, 58)).toEqual(WHITE);
    expect(pixel(43, 40)).toEqual(BLACK);
    expect(pixel(157, 40)).toEqual(BLACK);
  });

  it('draws a translucent stroke over the fill, and over the background only outside the fill', () => {
    const { pixel } = render([painted({ EllipseColor: '#80FFFFFF', EllipseThickness: 10 })]);
    // The fill reaches the middle of the stroke (radius 25): its inner half is over red, its outer half over black.
    expect(pixel(50, 27)).toEqual([255, 128, 128, 255]);
    expect(pixel(50, 22)).toEqual([128, 128, 128, 255]);
  });

  it('draws only the stroke when the fill is transparent', () => {
    const { pixel } = render([
      painted({ FillColor: '#00FFFFFF', EllipseThickness: 4, EllipseColor: '#FFFFCB31' }),
    ]);
    expect(pixel(50, 21)).toEqual([255, 203, 49, 255]);
    expect(pixel(50, 50)).toEqual(BLACK);
  });

  it('takes the absolute value of a negative thickness, as WPF does', () => {
    const { pixel, warnings } = render([painted({ EllipseThickness: -10 })]);
    expect(pixel(50, 22)).toEqual(WHITE);
    expect(pixel(50, 31)).toEqual(RED);
    expect(warnings).toEqual([]);
  });

  it('draws nothing outside the box when the thickness exceeds it', () => {
    const { pixel, warnings } = render([painted({ EllipseThickness: 100 })]);
    expect(pixel(10, 50)).toEqual(BLACK);
    expect(pixel(90, 50)).toEqual(BLACK);
    expect(pixel(50, 10)).toEqual(BLACK);
    expect(warnings).toEqual([]);
  });

  it('paints the background over the whole box, the ellipse over it and the border over both', () => {
    const { pixel, warnings } = render([
      painted({
        Left: 20,
        Top: 10,
        BackgroundColor: '#FF0000FF',
        BorderStyle: {
          BorderColor: '#FFFFFFFF',
          BorderLeft: 3,
          BorderTop: 3,
          BorderRight: 3,
          BorderBottom: 3,
        },
      }),
    ]);
    // Centre (50, 40), radius 30.
    expect(pixel(50, 40)).toEqual(RED);
    expect(pixel(50, 13)).toEqual(RED);
    // The ellipse reaches the box's edge, where the border covers it.
    expect(pixel(50, 11)).toEqual(WHITE);
    expect(pixel(21, 40)).toEqual(WHITE);
    // The background shows in the corners, inside the border: (23.5, 13.5) is 37.5 from the centre.
    expect(pixel(23, 13)).toEqual(BLUE);
    expect(pixel(21, 11)).toEqual(WHITE);
    expect(warnings).toEqual([]);
  });

  it('turns about the centre of the box and fades with its Opacity', () => {
    const { pixel } = render([
      painted({
        Left: 100,
        Top: 10,
        Width: 60,
        Height: 20,
        FillColor: '#FFFE0000',
        Rotation: 90,
        Opacity: 50,
      }),
    ]);
    // Turned about (130, 20) it is 20 wide and 60 tall.
    expect(pixel(130, 45)).toEqual([127, 0, 0, 255]);

    expect(pixel(110, 20)).toEqual(BLACK);
    expect(pixel(150, 20)).toEqual(BLACK);
  });

  it('draws over an earlier item, leaving the corners of its box see-through', () => {
    const { pixel } = render([
      rectangle('back', {
        Left: 0,
        Top: 0,
        Width: 100,
        Height: 100,
        BackgroundColor: '#FF0000FF',
      }),
      painted({ Left: 50, Top: 20, Width: 100, Height: 60 }),
    ]);
    expect(pixel(100, 50)).toEqual(RED);
    expect(pixel(51, 21)).toEqual(BLUE);
    expect(pixel(51, 78)).toEqual(BLUE);
    expect(pixel(151, 21)).toEqual(BLACK);
  });

  it('says which of its three keys is missing and draws what it can', () => {
    const { pixel, warnings } = render([
      painted({ FillColor: undefined, EllipseColor: undefined, EllipseThickness: undefined }),
      painted({ Left: 100, EllipseColor: undefined, EllipseThickness: 10 }),
    ]);
    expect(pixel(50, 50)).toEqual(BLACK);
    expect(pixel(130, 50)).toEqual(RED);
    expect(pixel(130, 22)).toEqual(RED);
    expect(warnings).toEqual([
      'EllipseItem "e" has no FillColor; no fill is drawn.',
      'EllipseItem "e" has no EllipseColor; no stroke is drawn.',
      'EllipseItem "e" has no EllipseThickness; no stroke is drawn.',
      'EllipseItem "e" has no EllipseColor; no stroke is drawn.',
    ]);
  });

  it('says that a named background image is not shown, and nothing when none is named', () => {
    const named = (name: string, value: string) =>
      // The key is not declared: the model keeps it as it is.
      ellipse(name, {
        ...painted().props,
        Name: name,
        ...{ EllipseBackgroundImage: value },
      });
    const { pixel, warnings } = render([
      named('lamp', 'led_white'),
      named('none', 'None'),
      named('empty', ''),
      painted(),
    ]);
    expect(pixel(50, 50)).toEqual(RED);
    expect(warnings).toEqual([
      'EllipseItem "lamp" has the background image "led_white" (EllipseBackgroundImage), which the editor does not show.',
    ]);
  });

  it('says when a colour is not a colour, and does not draw that part', () => {
    const { pixel, warnings } = render([
      painted({ FillColor: 'red', EllipseColor: '#FFF', EllipseThickness: 10 }),
    ]);
    expect(pixel(50, 50)).toEqual(BLACK);
    expect(pixel(50, 22)).toEqual(BLACK);
    expect(warnings).toEqual([
      'EllipseItem "e" has an invalid FillColor "red"; no fill is drawn.',
      'EllipseItem "e" has an invalid EllipseColor "#FFF"; no stroke is drawn.',
    ]);
  });
});

describe.each([1, 2])('group opacity at scale %i', (scale) => {
  const red = '#FFCC3430';
  const blue = '#FF2060E0';
  const halfRed = [102, 26, 24, 255];
  const halfBlue = [16, 48, 112, 255];
  const back = rectangle('back', { Left: 0, Top: 0, BackgroundColor: red });
  const front = rectangle('front', { Left: 20, Top: 0, BackgroundColor: blue });
  const draw = (items: Item[]) => render(items, undefined, scale);

  it('fades overlapping layer children together without a warning', () => {
    const { pixel, warnings } = draw([layer('half', [back, front], { Opacity: 50 })]);
    // #2060E0 × 0.5 over black: (16, 48, 112), with no red from the first child.
    expect(pixel(25, 20)).toEqual(halfBlue);
    expect(pixel(10, 20)).toEqual(halfRed);
    expect(pixel(40, 20)).toEqual(halfBlue);
    expect(warnings).toEqual([]);
  });

  it('keeps a rotated child’s corners inside the faded layer composite', () => {
    const child = rectangle('turned', {
      Left: 80,
      Top: 30,
      Width: 40,
      Height: 40,
      Rotation: 45,
      BackgroundColor: blue,
    });
    const { pixel } = draw([layer('half', [child], { Opacity: 50 })]);
    // The top corner moves to (100, 50 − 20√2), so y = 25 is inside it but above the written box.
    expect(pixel(100, 25)).toEqual(halfBlue);
    expect(pixel(100, 50)).toEqual(halfBlue);
    expect(pixel(100, 20)).toEqual(BLACK);
  });

  it('sizes layer copies to their painted area, even when translated offscreen', () => {
    const { pixel, createSurface } = draw([
      layer('repeat', [front, layer('empty', [], { Repetitions: 20, RepeatLeftOffset: 100 })], {
        Opacity: 50,
        Repetitions: 2,
        RepeatLeftOffset: 500,
        RepeatTopOffset: 0,
      }),
    ]);
    expect(pixel(25, 20)).toEqual(halfBlue);
    expect(createSurface.mock.calls).toEqual([
      [30 * scale, 40 * scale],
      [1, 1],
      [1, 1],
    ]);
  });

  it('multiplies nested layer and item opacity after each composite', () => {
    const inner = layer('inner', [back, front], { Opacity: 50 });
    const faint = rectangle('faint', { Left: 60, Top: 0, BackgroundColor: blue, Opacity: 50 });
    const { pixel } = draw([
      layer('outer', [layer('both', [inner, faint], { Opacity: 50 })], { Opacity: 50 }),
    ]);
    // 0.5 × 0.5 × 0.5 of the opaque blue, from two layers and either a third layer or an item.
    expect(pixel(25, 20)).toEqual([4, 12, 28, 255]);
    expect(pixel(65, 20)).toEqual([4, 12, 28, 255]);
  });

  it('fades a group with its children and clips them to its box', () => {
    const { pixel, warnings } = draw([
      groupItem('half', [back, front], { Width: 40, Opacity: 50, BackgroundColor: red }),
    ]);
    expect(pixel(45, 25)).toEqual(halfBlue);
    expect(pixel(59, 25)).toEqual(halfBlue);
    expect(pixel(60, 25)).toEqual(BLACK);
    expect(warnings).toEqual([]);
  });

  it('fades an ellipse stroke and fill together', () => {
    const { pixel } = draw([
      ellipse('stroked', {
        Left: 20,
        Top: 20,
        Width: 60,
        Height: 60,
        FillColor: red,
        EllipseColor: blue,
        EllipseThickness: 10,
        Opacity: 50,
      }),
    ]);
    // The stroke's inner half covers the fill; its outer half is over black only.
    expect(pixel(72, 50)).toEqual(halfBlue);
    expect(pixel(77, 50)).toEqual(halfBlue);
    expect(pixel(50, 50)).toEqual(halfRed);
  });

  it('fades a rectangle background and border together', () => {
    const { pixel } = draw([
      rectangle('framed', {
        BackgroundColor: red,
        BorderStyle: { BorderLeft: 4, BorderColor: blue },
        Opacity: 50,
      }),
    ]);
    expect(pixel(11, 40)).toEqual(halfBlue);
    expect(pixel(15, 40)).toEqual(halfRed);
  });

  it('draws the complete rotated composite beyond the original box', () => {
    const { pixel } = draw([
      rectangle('turned', {
        Left: 60,
        Top: 40,
        Width: 60,
        Height: 20,
        Rotation: 90,
        Opacity: 50,
        BackgroundColor: red,
        BorderStyle: { BorderLeft: 3, BorderRight: 3, BorderColor: blue },
      }),
    ]);
    // Around (90, 50), the box becomes x 80–99 and y 20–79; the borders turn with it.
    expect(pixel(80, 20)).toEqual(halfBlue);
    expect(pixel(99, 79)).toEqual(halfBlue);
    expect(pixel(90, 50)).toEqual(halfRed);
    expect(pixel(90, 19)).toEqual(BLACK);
    expect(pixel(90, 80)).toEqual(BLACK);
  });

  it('does not allocate for opaque, zero-opacity or invisible items and layers', () => {
    const { pixel, createSurface } = draw([
      layer(
        'opaque',
        [rectangle('opaque', { Left: 0, Top: 0, BackgroundColor: blue, Opacity: 100 })],
        { Opacity: 100 },
      ),
      layer('zero', [front], { Opacity: 0 }),
      layer('hidden', [front], { Visible: false, Opacity: 50 }),
      rectangle('zero', { Left: 40, Top: 0, BackgroundColor: blue, Opacity: 0 }),
      rectangle('hidden', { Left: 60, Top: 0, BackgroundColor: blue, Visible: false, Opacity: 50 }),
    ]);
    expect(createSurface).not.toHaveBeenCalled();
    expect(pixel(20, 20)).toEqual([32, 96, 224, 255]);
    expect(pixel(35, 20)).toEqual(BLACK);
    expect(pixel(55, 20)).toEqual(BLACK);
    expect(pixel(65, 20)).toEqual(BLACK);
  });
});
