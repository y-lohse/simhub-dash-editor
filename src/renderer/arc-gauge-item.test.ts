import { createCanvas } from '@napi-rs/canvas';
import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { ArcGaugeItemProps, Item } from '../model/dashboard';
import { parseDjson } from '../model/parse-djson';
import { arcSweeps, sweepFraction } from './arc-gauge-item';
import { renderScreen } from './render-screen';
import { createTestSurface } from './test-fixtures/create-test-surface';
import { NO_WIDGETS } from './test-fixtures/no-widgets';

describe('sweepFraction', () => {
  it('is clamped to the range, below, at and above it', () => {
    expect(sweepFraction(-20, 0, 100, 0)).toBe(0);
    expect(sweepFraction(0, 0, 100, 0)).toBe(0);
    expect(sweepFraction(37, 0, 100, 0)).toBe(0.37);
    expect(sweepFraction(100, 0, 100, 0)).toBe(1);
    expect(sweepFraction(150, 0, 100, 0)).toBe(1);
  });

  it('is 0 for a zero range and inverted for a minimum above the maximum', () => {
    expect(sweepFraction(50, 50, 50, 0)).toBe(0);
    expect(sweepFraction(80, 50, 50, 10)).toBe(0);
    expect(sweepFraction(75, 100, 0, 0)).toBe(0.25);
    expect(sweepFraction(150, 100, 0, 0)).toBe(0);
    expect(sweepFraction(-10, 100, 0, 0)).toBe(1);
  });

  it('rounds down to a whole step', () => {
    expect(sweepFraction(75, 0, 100, 10)).toBe(0.7);
    expect(sweepFraction(79.9, 0, 100, 10)).toBe(0.7);
    expect(sweepFraction(80, 0, 100, 10)).toBe(0.8);
    expect(sweepFraction(29, 0, 100, 100)).toBe(0.29);
    expect(sweepFraction(150, 0, 100, 10)).toBe(1);
    expect(sweepFraction(75, 0, 100, -4)).toBe(0.75);
  });
});

// `ValueSweep`, `BackgroundStartAngle` and `BackgroundSweep` as SimHub saved them in public
// dashboards (docs/format/simhub-item-model.md, ArcGaugeItem).
describe('arcSweeps', () => {
  it.each([
    // value, min, max, steps, start, sweep, counter-clockwise, then SimHub's three numbers
    [37, 0, 100, 0, 0, 360, false, 133.2, 133.2, 226.8],
    [50, 0, 90, 0, -90, 180, false, 100, 10, 80],
    [50, 0, 300, 100, -120, 90, false, 14.4, -105.6, 75.6],
    [50, 0, 300, 100, 120, 90, true, -14.4, 105.6, -75.6],
    [0.5, 0, 2, 10, 120, 60, true, -12, 108, -48],
    [100, 0, 100, 0, -104.8, 29.4, false, 29.4, -75.4, 0],
  ])(
    'for %s of %s..%s with %s steps from %s over %s (ccw %s)',
    (value, min, max, steps, start, sweep, ccw, valueSweep, backgroundStart, backgroundSweep) => {
      const arcs = arcSweeps(start, sweep, ccw, sweepFraction(value, min, max, steps));
      expect(arcs.valueSweep).toBeCloseTo(valueSweep, 9);
      expect(arcs.backgroundStart).toBeCloseTo(backgroundStart, 9);
      expect(arcs.backgroundSweep).toBeCloseTo(backgroundSweep, 9);
    },
  );
});

const TYPE = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.ArcGaugeItem, SimHub.Plugins';
const BLACK = [0, 0, 0, 255];
const RED = [255, 0, 0, 255];
const BLUE = [0, 0, 255, 255];
const GREEN = [0, 255, 0, 255];
const HALF_RED = [128, 0, 0, 255];

const PROPS: ArcGaugeItemProps = {
  $type: TYPE,
  Name: 'arc',
  Visible: true,
  Left: 50,
  Top: 20,
  Width: 160,
  Height: 160,
  ArcThickness: 20,
  SweepStartAngle: 0,
  SweepAngle: 360,
  SweepAngleCounterClockWise: false,
  SweepMinValue: 0,
  SweepMaxValue: 100,
  Value: 25,
  SweepColor: '#FFFF0000',
  SweepBackgroundColor: '#FF0000FF',
  UseEllipse: false,
  SweepRangeSteps: 0,
  CompleteCircleEnabled: false,
  CompleteCircleColor: '#FF00FF00',
};

function render(items: Item[]) {
  const ctx = createCanvas(300, 200).getContext('2d');
  const { warnings } = renderScreen(
    ctx,
    { width: 300, height: 200 },
    { BaseWidth: 300, BaseHeight: 200, BackgroundColor: '#FF000000' },
    { BackgroundColor: '#FF000000', Items: items },
    {
      fonts: { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() },
      images: new Map(),
      ...NO_WIDGETS,
      createSurface: createTestSurface,
    },
  );
  const pixel = (x: number, y: number) => [
    ...ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data,
  ];
  return { pixel, warnings };
}

/** A gauge with `props` over the ones above, `undefined` removing a key. */
function draw(props: Partial<Record<keyof ArcGaugeItemProps | 'SweepImage', unknown>> = {}) {
  const merged = Object.fromEntries(
    Object.entries({ ...PROPS, ...props }).filter(([, value]) => value !== undefined),
  );
  const parsed = parseDjson(
    strToU8(JSON.stringify({ Screens: [{ Items: [merged] }] })),
    'arc.djson',
  );
  if (!parsed.ok) throw new Error(parsed.error.message);
  const drawn = render(parsed.value.Screens?.[0]?.Items ?? []);
  // The middle of the ring, or of the ellipse's, `degrees` clockwise from the top.
  const at = (degrees: number, radiusX = 70, radiusY = radiusX) => {
    const angle = (degrees * Math.PI) / 180;
    return drawn.pixel(130 + radiusX * Math.sin(angle), 100 - radiusY * Math.cos(angle));
  };
  return { ...drawn, at };
}

/** The colours every 10°, from 5°, clockwise from the top. */
function ring(at: (degrees: number) => number[]) {
  const names = new Map([
    [BLACK.join(), '.'],
    [RED.join(), 'R'],
    [BLUE.join(), 'B'],
    [GREEN.join(), 'G'],
  ]);
  return Array.from({ length: 36 }, (_, i) => names.get(at(i * 10 + 5).join()) ?? '?').join('');
}

const runs = (...parts: [string, number][]) =>
  parts.map(([colour, degrees]) => colour.repeat(degrees / 10)).join('');

describe('ArcGaugeItem', () => {
  it.each([
    ['from the top, clockwise', {}, runs(['R', 90], ['B', 270])],
    [
      'from the top, counter-clockwise',
      { SweepAngleCounterClockWise: true },
      runs(['B', 270], ['R', 90]),
    ],
    [
      'from 90, to the right of the centre',
      { SweepStartAngle: 90 },
      runs(['B', 90], ['R', 90], ['B', 180]),
    ],
    [
      'from -90 over 180: the top half',
      { SweepStartAngle: -90, SweepAngle: 180, Value: 50 },
      runs(['B', 90], ['.', 180], ['R', 90]),
    ],
    [
      'from 90 over 180 counter-clockwise: the top half, from the right',
      { SweepStartAngle: 90, SweepAngle: 180, SweepAngleCounterClockWise: true, Value: 50 },
      runs(['R', 90], ['.', 180], ['B', 90]),
    ],
    ['a negative length turns the other way', { SweepAngle: -360 }, runs(['B', 270], ['R', 90])],
    ['a length over 360 is 360', { SweepAngle: 720 }, runs(['R', 90], ['B', 270])],
    ['below the range', { Value: -30 }, runs(['B', 360])],
    ['at the minimum', { Value: 0 }, runs(['B', 360])],
    ['at the maximum', { Value: 100 }, runs(['R', 360])],
    ['above the range', { Value: 130 }, runs(['R', 360])],
    ['a zero range', { SweepMinValue: 50, SweepMaxValue: 50, Value: 80 }, runs(['B', 360])],
    [
      'a minimum above the maximum',
      { SweepMinValue: 100, SweepMaxValue: 0, Value: 75 },
      runs(['R', 90], ['B', 270]),
    ],
    ['steps round down', { Value: 49, SweepRangeSteps: 4 }, runs(['R', 90], ['B', 270])],
    ['a step reached', { Value: 50, SweepRangeSteps: 4 }, runs(['R', 180], ['B', 180])],
    [
      'the full circle behind a shorter arc',
      { SweepAngle: 180, CompleteCircleEnabled: true, Value: 50 },
      runs(['R', 90], ['B', 90], ['G', 180]),
    ],
  ])('%s', (_name, props, expected) => {
    const { at, warnings } = draw(props);
    expect(ring(at)).toBe(expected);
    expect(warnings).toEqual([]);
  });

  it('keeps the thickness inside the box, from its edge inwards', () => {
    const { pixel } = draw({ Value: 100 });
    // Down the middle from above the box: its top is at 20.
    expect([19, 21, 38, 42].map((y) => pixel(130, y))).toEqual([BLACK, RED, RED, BLACK]);
    expect([49, 51, 68, 72].map((x) => pixel(x, 100))).toEqual([BLACK, RED, RED, BLACK]);
  });

  it('draws a circle of the smaller side, centred, in a box that is not square', () => {
    const { pixel } = draw({ Left: 10, Width: 240, Height: 100, Top: 50, Value: 100 });
    // The circle spans 80..180 across.
    expect([pixel(12, 100), pixel(82, 100), pixel(177, 100), pixel(130, 52)]).toEqual([
      BLACK,
      RED,
      RED,
      RED,
    ]);
  });

  it('draws an ellipse filling the box with UseEllipse, its angles those of the circle', () => {
    const box = { Left: 30, Width: 200, Height: 100, Top: 50, UseEllipse: true };
    const full = draw({ ...box, Value: 100 });
    expect([full.pixel(32, 100), full.pixel(227, 100), full.pixel(130, 52)]).toEqual([
      RED,
      RED,
      RED,
    ]);
    // 45° of the circle, stretched: at (193.6, 68.2). The ray at 45° would cross at about (165, 65).
    const eighth = draw({ ...box, SweepAngle: 45, Value: 100 });
    expect(eighth.at(40, 90, 40)).toEqual(RED);
    expect(eighth.at(50, 90, 40)).toEqual(BLACK);
  });

  it('ends the arc of an ellipse on a line between the same angle of both edges', () => {
    const { pixel } = draw({
      Left: 10,
      Width: 280,
      Height: 140,
      Top: 30,
      UseEllipse: true,
      ArcThickness: 24,
      SweepAngle: 45,
      Value: 100,
      CompleteCircleEnabled: true,
    });
    // From the centre at 150,100: the cut goes from (99, -49.5) to (82, -32.5).
    expect([pixel(246, 51), pixel(234, 67)]).toEqual([RED, GREEN]);
  });

  it('draws the unfilled arc only after the filled one, not under it', () => {
    const { at } = draw({ SweepColor: '#80FF0000' });
    expect(at(45)).toEqual(HALF_RED);
    expect(at(180)).toEqual(BLUE);
  });

  it('draws the full circle only outside the sweep, not under either arc', () => {
    const { at } = draw({
      SweepAngle: 180,
      Value: 50,
      SweepColor: '#80FF0000',
      SweepBackgroundColor: '#800000FF',
      CompleteCircleEnabled: true,
    });
    expect(at(45)).toEqual(HALF_RED);
    expect(at(135)).toEqual([0, 0, 128, 255]);
    expect(at(270)).toEqual(GREEN);
  });

  it('draws the rest of the circle on the other side for a sweep the other way', () => {
    const { at } = draw({ SweepAngle: -90, Value: 100, CompleteCircleEnabled: true });
    expect(ring(at)).toBe(runs(['G', 270], ['R', 90]));
  });

  it('draws nothing for a thickness of 0, and a pie for one over the radius', () => {
    const none = draw({ ArcThickness: 0, Value: 100 });
    expect(none.at(45, 79)).toEqual(BLACK);
    expect(none.warnings).toEqual([]);
    const pie = draw({ ArcThickness: 500, Value: 100 });
    expect([pie.pixel(130, 100), pie.pixel(130, 22), pie.pixel(130, 18)]).toEqual([
      RED,
      RED,
      BLACK,
    ]);
  });

  it.each(['SweepStartAngle', 'SweepAngle', 'ArcThickness'] as const)(
    'draws no arc and says so without %s',
    (key) => {
      const { at, warnings } = draw({ [key]: undefined });
      expect(ring(at)).toBe(runs(['.', 360]));
      expect(warnings).toEqual([`ArcGaugeItem "arc" has no ${key}; no arc is drawn.`]);
    },
  );

  it.each(['Value', 'SweepMinValue', 'SweepMaxValue'] as const)(
    'draws only the unfilled arc and says so without %s',
    (key) => {
      const { at, warnings } = draw({ [key]: undefined });
      expect(ring(at)).toBe(runs(['B', 360]));
      expect(warnings).toEqual([`ArcGaugeItem "arc" has no ${key}; no filled arc is drawn.`]);
    },
  );

  it.each(['SweepAngleCounterClockWise', 'UseEllipse', 'CompleteCircleEnabled'] as const)(
    'takes a missing %s as off and says so',
    (key) => {
      const { at, warnings } = draw({ [key]: undefined });
      expect(ring(at)).toBe(runs(['R', 90], ['B', 270]));
      expect(warnings).toEqual([`ArcGaugeItem "arc" has no ${key}; it is drawn as off.`]);
    },
  );

  it('draws without steps, silently, when SweepRangeSteps is absent', () => {
    const { at, warnings } = draw({ SweepRangeSteps: undefined });
    expect(ring(at)).toBe(runs(['R', 90], ['B', 270]));
    expect(warnings).toEqual([]);
  });

  it('says which colour is missing or invalid, and draws the rest', () => {
    const missing = draw({ SweepColor: undefined });
    expect(ring(missing.at)).toBe(runs(['.', 90], ['B', 270]));
    expect(missing.warnings).toEqual([
      'ArcGaugeItem "arc" has no SweepColor; that arc is not drawn.',
    ]);
    const invalid = draw({ SweepBackgroundColor: 'blue' });
    expect(ring(invalid.at)).toBe(runs(['R', 90], ['.', 270]));
    expect(invalid.warnings).toEqual([
      'ArcGaugeItem "arc" has an invalid SweepBackgroundColor "blue"; that arc is not drawn.',
    ]);
  });

  it('says so for a negative thickness and for an image it does not draw', () => {
    expect(draw({ ArcThickness: -5 }).warnings).toEqual([
      'ArcGaugeItem "arc" has a negative ArcThickness -5; no arc is drawn.',
    ]);
    expect(draw({ SweepImage: 'dial' }).warnings).toEqual([
      'ArcGaugeItem "arc" has SweepImage "dial", an image which is not drawn yet.',
    ]);
    expect(draw({ SweepImage: 'None' }).warnings).toEqual([]);
  });
});
