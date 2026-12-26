import { createCanvas, type Canvas, type Image } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import type { JsonObject } from '../model/dashboard';
import { serializeDjson } from '../model/export-djson';
import { parseDjson } from '../model/parse-djson';
import { drawScreen } from './draw-screen';
import type { ScreenAssets } from './render-screen';

const BLACK = [0, 0, 0, 255];
const RED = [255, 0, 0, 255];
const BLUE = [0, 0, 255, 255];
const GREEN = [0, 255, 0, 255];

function item(kind: string, props: JsonObject): JsonObject {
  return {
    $type: `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${kind}, SimHub.Plugins`,
    Visible: true,
    ...props,
  };
}

function rect(props: JsonObject = {}): JsonObject {
  return item('RectangleItem', {
    Left: 4,
    Top: 4,
    Width: 4,
    Height: 4,
    BackgroundColor: '#FFFF0000',
    ...props,
  });
}

function layer(props: JsonObject, ...children: JsonObject[]): JsonObject {
  return item('Layer', { Name: 'rows', Childrens: children, ...props });
}

function draw(...items: JsonObject[]) {
  const json = JSON.stringify({
    BaseWidth: 1050,
    BaseHeight: 140,
    BackgroundColor: '#FF000000',
    Screens: [{ BackgroundColor: '#00000000', Items: items }],
  }).replaceAll('"overflow"', '1e999');
  const parsed = parseDjson(new TextEncoder().encode(json), 'rows.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  const screen = parsed.value.Screens?.[0];
  if (screen === undefined) throw new Error('Missing test screen');
  const canvas = createCanvas(1, 1);
  const assets: ScreenAssets<Canvas | Image> = {
    fonts: { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() },
    images: new Map(),
    widgetScreens: new Map(),
    layerCopies: new Map(),
    layerScreens: { below: [], above: [] },
    widgets: new Map([
      [
        'child.djson',
        {
          dashboard: {
            BaseWidth: 4,
            BaseHeight: 4,
            BackgroundColor: '#FF0000FF',
            Screens: [{ BackgroundColor: '#00000000' }],
          },
          images: new Map(),
        },
      ],
    ]),
    createSurface(width, height) {
      const bitmap = createCanvas(width, height);
      return { bitmap, ctx: bitmap.getContext('2d') };
    },
  };
  const { warnings } = drawScreen(canvas, parsed.value, screen, assets, 1);
  const ctx = canvas.getContext('2d');
  return {
    warnings,
    exported: serializeDjson(parsed.value),
    pixel: (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data],
  };
}

interface Placement {
  name: string;
  props: JsonObject;
  painted: [number, number][];
  blank: [number, number][];
}

const placements: Placement[] = [
  {
    name: 'zero extra copies',
    props: { Repetitions: 0, RepeatLeftOffset: 10, RepeatTopOffset: 0 },
    painted: [[5, 5]],
    blank: [[15, 5]],
  },
  {
    name: 'three extra copies down with both offsets missing',
    props: { Repetitions: 3 },
    painted: [
      [5, 5],
      [5, 35],
      [5, 65],
      [5, 95],
    ],
    blank: [[5, 125]],
  },
  {
    name: 'four extra copies across',
    props: { Repetitions: 4, RepeatLeftOffset: 10, RepeatTopOffset: 0 },
    painted: [
      [5, 5],
      [15, 5],
      [25, 5],
      [35, 5],
      [45, 5],
    ],
    blank: [
      [55, 5],
      [45, 35],
    ],
  },
  {
    name: 'two extra copies on a diagonal',
    props: { Repetitions: 2, RepeatLeftOffset: 11, RepeatTopOffset: 7 },
    painted: [
      [5, 5],
      [16, 12],
      [27, 19],
    ],
    blank: [
      [38, 26],
      [27, 5],
      [5, 19],
    ],
  },
  {
    name: 'missing left offset with an explicit top offset',
    props: { Repetitions: 2, RepeatTopOffset: 8 },
    painted: [
      [5, 5],
      [5, 13],
      [5, 21],
    ],
    blank: [
      [5, 29],
      [5, 35],
    ],
  },
  {
    name: 'missing top offset with an explicit left offset',
    props: { Repetitions: 2, RepeatLeftOffset: 8 },
    painted: [
      [5, 5],
      [13, 35],
      [21, 65],
    ],
    blank: [
      [29, 95],
      [21, 5],
    ],
  },
];

function widget(Top: number, Left = 4) {
  return item('WidgetItem', {
    AutoSize: true,
    FileName: 'child.djson',
    InitialScreenIndex: 0,
    Width: 4,
    Height: 4,
    Left,
    Top,
  });
}

describe('Layer repetitions', () => {
  it.each(placements)('draws $name', ({ props, painted, blank }) => {
    const { pixel, warnings } = draw(layer(props, rect()));
    for (const point of painted) expect(pixel(...point)).toEqual(RED);
    for (const point of blank) expect(pixel(...point)).toEqual(BLACK);
    expect(warnings).toEqual([]);
  });

  it('composes a 3 × 4 grid and stops at both ends', () => {
    const inner = layer({ Repetitions: 3, RepeatLeftOffset: 10, RepeatTopOffset: 0 }, rect());
    const { pixel, warnings } = draw(layer({ Repetitions: 2, RepeatTopOffset: 15 }, inner));
    for (const y of [5, 20, 35]) {
      for (const x of [5, 15, 25, 35]) expect(pixel(x, y)).toEqual(RED);
      expect(pixel(45, y)).toEqual(BLACK);
    }
    expect(pixel(35, 50)).toEqual(BLACK);
    expect(warnings).toEqual([]);
  });

  it.each([-1, -3])('hides the entire layer for Repetitions %s', (Repetitions) => {
    const { pixel, warnings } = draw(layer({ Repetitions }, rect()));
    expect(pixel(5, 5)).toEqual(BLACK);
    expect(pixel(5, 35)).toEqual(BLACK);
    expect(warnings).toEqual([]);
  });

  it('preserves child and layer visibility and paints copies in order', () => {
    const { pixel, warnings } = draw(
      layer(
        { Repetitions: 1, RepeatLeftOffset: 8, RepeatTopOffset: 0 },
        rect({ Width: 20 }),
        rect({ Left: 14, Width: 4, BackgroundColor: '#FF0000FF' }),
        rect({ Visible: false, Width: 50, BackgroundColor: '#FF00FF00' }),
      ),
      layer({ Repetitions: 2, Visible: false }, rect({ Top: 14 })),
    );
    expect(pixel(15, 5)).toEqual(RED); // Later copy's red covers the original's blue.
    expect(pixel(23, 5)).toEqual(BLUE); // Later child is on top within that copy.
    expect(pixel(31, 5)).toEqual(RED);
    expect(pixel(32, 5)).toEqual(BLACK);
    expect(pixel(5, 15)).toEqual(BLACK);
    expect(pixel(5, 45)).toEqual(BLACK);
    expect(warnings).toEqual([]);
  });

  it('fades each layer copy separately, including where copies overlap', () => {
    const { pixel, warnings } = draw(
      layer(
        { Repetitions: 1, RepeatLeftOffset: 4, RepeatTopOffset: 0, Opacity: 50 },
        rect({ Width: 8 }),
        rect({ Left: 6, Width: 4 }),
      ),
    );
    expect(pixel(5, 5)).toEqual([128, 0, 0, 255]);
    // Where children in one copy overlap, red is still at 50%; where copies overlap, it is at 75%.
    expect(pixel(7, 5)).toEqual([128, 0, 0, 255]);
    const [red, green, blue, alpha] = pixel(9, 5);
    expect(Math.abs((red ?? 0) - 191)).toBeLessThanOrEqual(1);
    expect([green, blue, alpha]).toEqual([0, 0, 255]);
    expect(pixel(15, 5)).toEqual([128, 0, 0, 255]);
    expect(pixel(16, 5)).toEqual(BLACK);
    expect(warnings).toEqual([]);
  });

  it('keeps widgets in the original only, even inside a nested layer', () => {
    const { pixel, warnings } = draw(
      layer(
        { Repetitions: 2, RepeatLeftOffset: 10, RepeatTopOffset: 0 },
        widget(4),
        layer({}, widget(10)),
        rect({ Top: 16, BackgroundColor: '#FF00FF00' }),
      ),
    );
    for (const y of [5, 11]) {
      expect(pixel(5, y)).toEqual(BLUE);
      expect(pixel(15, y)).toEqual(BLACK);
      expect(pixel(25, y)).toEqual(BLACK);
    }
    expect(pixel(25, 17)).toEqual(GREEN);
    expect(pixel(35, 17)).toEqual(BLACK);
    expect(warnings).toEqual([expect.stringContaining('not drawn in extra layer copies')]);
  });

  it('omits a widget from the copied group stack without changing the original stack', () => {
    const group = item('GroupItem', {
      Left: 4,
      Top: 4,
      Width: 8,
      Height: 12,
      ChildsPositioning: 1,
      Childrens: [widget(0, 0), rect({ Left: 0 })],
    });
    const { pixel, warnings } = draw(
      layer({ Repetitions: 2, RepeatLeftOffset: 10, RepeatTopOffset: 0 }, group),
    );
    expect(pixel(5, 5)).toEqual(BLUE);
    expect(pixel(5, 9)).toEqual(RED);
    expect(pixel(25, 5)).toEqual(RED);
    expect(pixel(25, 9)).toEqual(BLACK);
    expect(pixel(35, 5)).toEqual(BLACK);
    expect(warnings).toEqual([expect.stringContaining('not drawn in extra layer copies')]);
  });

  it('draws the literal values in every copy and round-trips PrepareRepetitions unchanged', () => {
    const { pixel, exported, warnings } = draw(
      layer(
        { Repetitions: 1, PrepareRepetitions: false },
        rect({
          Left: 4,
          Bindings: { Left: { Mode: 2, Formula: { Expression: 'repeatindex() * 50' } } },
        }),
      ),
    );
    expect(pixel(5, 5)).toEqual(RED);
    expect(pixel(5, 35)).toEqual(RED);
    expect(pixel(5, 65)).toEqual(BLACK);
    expect(pixel(51, 35)).toEqual(BLACK);
    expect(exported).toContain('"PrepareRepetitions":false');
    expect(warnings).toEqual([]);
  });

  it.each(['Repetitions', 'RepeatLeftOffset', 'RepeatTopOffset'])(
    'falls back to the original for invalid %s',
    (key) => {
      for (const value of ['not a number', 'overflow', null]) {
        const { pixel, warnings } = draw(layer({ Repetitions: 2, [key]: value }, rect()));
        expect(pixel(5, 5)).toEqual(RED);
        expect(pixel(5, 35)).toEqual(BLACK);
        expect(pixel(5, 65)).toEqual(BLACK);
        expect(warnings).toEqual([expect.stringContaining(`invalid ${key}`)]);
      }
    },
  );

  it('reports an invalid offset without unhiding a layer with a negative count', () => {
    const { pixel, warnings } = draw(layer({ Repetitions: -1, RepeatTopOffset: 'bad' }, rect()));
    expect(pixel(5, 5)).toEqual(BLACK);
    expect(warnings).toEqual([expect.stringContaining('invalid RepeatTopOffset')]);
  });

  it('bounds copied group layout before painting the group', () => {
    const group = item('GroupItem', {
      Left: 4,
      Top: 4,
      Width: 8,
      Height: 8,
      ChildsPositioning: 1,
      BackgroundColor: '#FF00FF00',
      Childrens: Array.from({ length: 10_000 }, () => rect({ Visible: false })),
    });
    const { pixel, warnings } = draw(
      layer({ Repetitions: 1, RepeatLeftOffset: 10, RepeatTopOffset: 0 }, group),
      rect({ Top: 20 }),
    );
    expect(pixel(5, 5)).toEqual(GREEN);
    expect(pixel(15, 5)).toEqual(BLACK);
    expect(pixel(5, 21)).toEqual(RED);
    expect(warnings).toEqual([expect.stringContaining('10000 draw-visit limit')]);
  });

  it('caps absurd counts and stops after the last allowed copy', () => {
    const { pixel, warnings } = draw(
      layer({ Repetitions: 1e100, RepeatLeftOffset: 4, RepeatTopOffset: 0 }, rect()),
    );
    expect(pixel(1029, 5)).toEqual(RED);
    expect(pixel(1033, 5)).toEqual(BLACK);
    expect(warnings).toEqual([expect.stringContaining('only 256 extra copies')]);
  });

  it('bounds compounded copies without dropping later original items', () => {
    const inner = layer(
      { Name: 'inner', Repetitions: 256, RepeatLeftOffset: 4, RepeatTopOffset: 0 },
      rect(),
    );
    const outer = layer({ Repetitions: 30, RepeatTopOffset: 4 }, inner);
    const { pixel, warnings } = draw(outer, rect({ Left: 1, Top: 130 }));
    expect(pixel(1029, 5)).toEqual(RED);
    expect(pixel(1029, 125)).toEqual(BLACK);
    expect(pixel(2, 131)).toEqual(RED);
    expect(warnings).toEqual([expect.stringContaining('10000 draw-visit limit')]);
  });
});
