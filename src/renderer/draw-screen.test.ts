import { createCanvas, type Canvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import type { JsonObject } from '../model/dashboard';
import { parseDjson } from '../model/parse-djson';
import { drawScreen } from './draw-screen';
import type { ScreenAssets } from './render-screen';
import { createTestSurface } from './test-fixtures/create-test-surface';

function item(kind: string, props: JsonObject): JsonObject {
  return {
    $type: `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${kind}, SimHub.Plugins`,
    Visible: true,
    ...props,
  };
}

function box(Left: number, Top: number, BackgroundColor: string, rest: JsonObject = {}) {
  return item('RectangleItem', { Left, Top, Width: 30, Height: 20, BackgroundColor, ...rest });
}

function parse(Items: JsonObject[]) {
  const json = JSON.stringify({
    BaseWidth: 120,
    BaseHeight: 80,
    BackgroundColor: '#FF102030',
    Screens: [{ BackgroundColor: '#00000000', Items }],
  });
  const parsed = parseDjson(new TextEncoder().encode(json), 'view.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  const screen = parsed.value.Screens?.[0];
  if (screen === undefined) throw new Error('Missing test screen');
  return { dashboard: parsed.value, screen };
}

// Group opacity (offscreen canvases, nested), rotation, a rounded clip, a repeated layer and a
// widget, each crossing the part drawn.
const { dashboard, screen } = parse([
  item('Layer', {
    Opacity: 60,
    Repetitions: 2,
    RepeatLeftOffset: 25,
    RepeatTopOffset: 12,
    Childrens: [
      box(5, 5, '#FFFF0000', { Opacity: 50, Rotation: 20 }),
      box(15, 10, '#FF00FF00', {
        BorderStyle: { RadiusTopLeft: 9, BorderLeft: 3, BorderColor: '#80FFFFFF' },
      }),
    ],
  }),
  item('WidgetItem', {
    FileName: 'child.djson',
    InitialScreenIndex: 0,
    AutoSize: false,
    Opacity: 70,
    Rotation: 10,
    Left: 45,
    Top: 30,
    Width: 40,
    Height: 30,
  }),
  box(100, 70, '#FFFFFF00'),
]);

const assets: ScreenAssets<Canvas> = {
  fonts: { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() },
  images: new Map(),
  widgetScreens: new Map(),
  layerCopies: new Map(),
  layerScreens: { below: [], above: [] },
  widgets: new Map([
    [
      'child.djson',
      {
        dashboard: parse([box(-5, 4, '#FF0000FF', { Opacity: 80 })]).dashboard,
        images: new Map(),
      },
    ],
  ]),
  createSurface: createTestSurface,
};

describe('drawScreen with a part', () => {
  it.each([
    [1, { left: 20, top: 8, width: 50, height: 40 }],
    [4, { left: 150, top: 90, width: 160, height: 100 }],
    [16, { left: 900, top: 500, width: 300, height: 200 }],
  ])('draws the same pixels as the whole drawing at %s× on a canvas of its size', (ratio, part) => {
    const whole = createCanvas(1, 1);
    drawScreen(whole, dashboard, screen, assets, ratio);
    const canvas = createCanvas(1, 1);
    drawScreen(canvas, dashboard, screen, assets, ratio, part);
    expect([canvas.width, canvas.height]).toEqual([part.width, part.height]);
    const expected = whole
      .getContext('2d')
      .getImageData(part.left, part.top, part.width, part.height);
    const actual = canvas.getContext('2d').getImageData(0, 0, part.width, part.height);
    const differing = actual.data.filter(
      (value, i) => Math.abs(value - (expected.data[i] ?? 0)) > 80,
    );
    // Skia anti-aliases a slanted or curved edge slightly differently once translated; a part
    // drawn a pixel off would differ by far more.
    expect(differing).toHaveLength(0);
  });
});
