import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts, type Canvas, type Image } from '@napi-rs/canvas';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Item, JsonObject } from '../model/dashboard';
import { parseDjson } from '../model/parse-djson';
import { drawScreen } from './draw-screen';
import type { ScreenAssets } from './render-screen';

const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const BLUE = [0, 0, 255, 255];
const BLACK = [0, 0, 0, 255];

beforeAll(() => {
  GlobalFonts.registerFromPath(
    fileURLToPath(new URL('../model/test-fixtures/TurretRoad-Regular.ttf', import.meta.url)),
    'Turret Road',
  );
});

function item(kind: string, props: JsonObject): JsonObject {
  return {
    $type: `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${kind}, SimHub.Plugins`,
    Visible: true,
    ...props,
  };
}

function text(Text: string): JsonObject {
  return item('TextItem', {
    Left: 0,
    Top: 0,
    Width: 40,
    Height: 30,
    Font: 'Turret Road',
    FontSize: 24,
    TextColor: '#FFFFFFFF',
    Text,
  });
}

function rect(BackgroundColor: string, Left = 0): JsonObject {
  return item('RectangleItem', { Left, Top: 0, Width: 10, Height: 10, BackgroundColor });
}

function layer(props: JsonObject, ...Childrens: JsonObject[]): JsonObject {
  return item('Layer', { Name: 'rows', Childrens, ...props });
}

function parse(items: JsonObject[]) {
  const json = JSON.stringify({
    BaseWidth: 120,
    BaseHeight: 120,
    BackgroundColor: '#FF000000',
    Screens: [{ BackgroundColor: '#00000000', Items: items }],
  });
  const parsed = parseDjson(new TextEncoder().encode(json), 'copies.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  const screen = parsed.value.Screens?.[0];
  if (screen === undefined) throw new Error('Missing test screen');
  return { dashboard: parsed.value, screen };
}

/** Items as the live computation hands them over, parsed from JSON. */
function items(...json: JsonObject[]): Item[] {
  return parse(json).screen.Items ?? [];
}

function draw(screenItems: JsonObject[], layerCopies: Map<string, readonly Item[]>) {
  const { dashboard, screen } = parse(screenItems);
  const canvas = createCanvas(1, 1);
  const assets: ScreenAssets<Canvas | Image> = {
    fonts: {
      families: new Map([['turret road', 'Turret Road']]),
      simhubNames: new Map(),
      lineMetrics: new Map([['turret road', { baseline: 0.85, lineSpacing: 1.093 }]]),
    },
    images: new Map(),
    widgetScreens: new Map(),
    layerCopies,
    layerScreens: { below: [], above: [] },
    widgets: new Map(),
    createSurface(width, height) {
      const bitmap = createCanvas(width, height);
      return { bitmap, ctx: bitmap.getContext('2d') };
    },
  };
  const ctx = canvas.getContext('2d');
  const texts: string[] = [];
  const fillText = ctx.fillText.bind(ctx);
  vi.spyOn(ctx, 'fillText').mockImplementation((value, x, y) => {
    texts.push(`${value} at ${String(ctx.getTransform().f)}`);
    fillText(value, x, y);
  });
  const { warnings } = drawScreen(canvas, dashboard, screen, assets, 1);
  return {
    warnings,
    texts,
    pixel: (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data],
    /** Whether anything but black is painted in the area (inclusive). */
    painted: (x0: number, y0: number, x1: number, y1: number) => {
      const { data } = ctx.getImageData(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
      return data.some((value, i) => i % 4 !== 3 && value !== 0);
    },
  };
}

describe('computed layer copies', () => {
  it('draws each copy’s computed text in its place', () => {
    const { painted, texts } = draw(
      [layer({ Repetitions: 2, RepeatTopOffset: 40 }, text('1'))],
      new Map([
        ['0@2', items(text(''))],
        ['0@3', items(text('3'))],
      ]),
    );
    expect(painted(0, 0, 39, 29)).toBe(true);
    expect(painted(0, 40, 39, 69)).toBe(false);
    expect(painted(0, 80, 39, 109)).toBe(true);
    expect(texts).toEqual(['1 at 0', ' at 40', '3 at 80']);
  });

  it('draws the layer’s own children in a copy without computed children', () => {
    const { texts } = draw(
      [layer({ Repetitions: 2, RepeatTopOffset: 40 }, text('1'))],
      new Map([['0@3', items(text('3'))]]),
    );
    expect(texts).toEqual(['1 at 0', '1 at 40', '3 at 80']);
  });

  it('finds a nested layer’s copies under the enclosing copy’s path', () => {
    const inner = layer(
      { Name: 'cells', Repetitions: 1, RepeatLeftOffset: 40, RepeatTopOffset: 0 },
      rect('#FFFF0000'),
    );
    const { pixel } = draw(
      [layer({ Repetitions: 1, RepeatTopOffset: 40 }, inner)],
      new Map([
        ['0.0@2', items(rect('#FF00FF00'))],
        [
          '0@2',
          items(
            layer(
              { Name: 'cells', Repetitions: 1, RepeatLeftOffset: 40, RepeatTopOffset: 0 },
              rect('#FF0000FF'),
            ),
          ),
        ],
        ['0@2.0@2', items(rect('#FFFFFFFF'))],
      ]),
    );
    expect(pixel(5, 5)).toEqual(RED);
    expect(pixel(45, 5)).toEqual(GREEN);
    expect(pixel(5, 45)).toEqual(BLUE);
    expect(pixel(45, 45)).toEqual([255, 255, 255, 255]);
  });

  it('fades a copy whose computed children lie outside the original’s', () => {
    const { pixel } = draw(
      [
        layer(
          { Repetitions: 1, RepeatTopOffset: 40, Opacity: 100 * (128 / 255) },
          rect('#FFFF0000'),
        ),
      ],
      new Map([['0@2', items(rect('#FFFF0000', 60))]]),
    );
    expect(pixel(5, 5)).toEqual([128, 0, 0, 255]);
    expect(pixel(65, 45)).toEqual([128, 0, 0, 255]);
    expect(pixel(5, 45)).toEqual(BLACK);
  });

  it('draws nothing from copies without layerCopies entries differently from a static render', () => {
    const { pixel } = draw(
      [layer({ Repetitions: 1, RepeatTopOffset: 40 }, rect('#FFFF0000'))],
      new Map(),
    );
    expect(pixel(5, 5)).toEqual(RED);
    expect(pixel(5, 45)).toEqual(RED);
  });
});
