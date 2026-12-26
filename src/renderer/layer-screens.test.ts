import { createCanvas, type Canvas, type Image } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import type { Item, JsonObject, Screen } from '../model/dashboard';
import { parseDjson } from '../model/parse-djson';
import { drawScreen } from './draw-screen';
import type { LayerScreen, ScreenAssets } from './render-screen';

const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const BLUE = [0, 0, 255, 255];
const WHITE = [255, 255, 255, 255];
const YELLOW = [255, 255, 0, 255];
const BLACK = [0, 0, 0, 255];

function item(kind: string, props: JsonObject): JsonObject {
  return {
    $type: `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${kind}, SimHub.Plugins`,
    Visible: true,
    ...props,
  };
}

/** A square of `size` centred on the 100 × 100 screen. */
function square(BackgroundColor: string, size: number): JsonObject {
  const offset = (100 - size) / 2;
  return item('RectangleItem', {
    Left: offset,
    Top: offset,
    Width: size,
    Height: size,
    BackgroundColor,
  });
}

function screen(Name: string, items: JsonObject[], BackgroundColor = '#00000000'): JsonObject {
  return { Name, BackgroundColor, Items: items };
}

function parse(screens: JsonObject[]) {
  const json = JSON.stringify({
    BaseWidth: 100,
    BaseHeight: 100,
    BackgroundColor: '#FF000000',
    Screens: screens,
  });
  const parsed = parseDjson(new TextEncoder().encode(json), 'layers.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  return { dashboard: parsed.value, screens: parsed.value.Screens ?? [] };
}

function layer(screen: Screen | undefined, layerCopies = new Map<string, readonly Item[]>()) {
  if (screen === undefined) throw new Error('Missing test screen');
  return { screen, widgetScreens: new Map(), layerCopies } satisfies LayerScreen;
}

function draw(
  screens: JsonObject[],
  layerScreens: (parsed: readonly Screen[]) => ScreenAssets<unknown>['layerScreens'],
  layerCopies = new Map<string, readonly Item[]>(),
) {
  const parsed = parse(screens);
  const main = parsed.screens[0];
  if (main === undefined) throw new Error('Missing test screen');
  const canvas = createCanvas(1, 1);
  const assets: ScreenAssets<Canvas | Image> = {
    fonts: { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() },
    images: new Map(),
    widgetScreens: new Map(),
    layerCopies,
    layerScreens: layerScreens(parsed.screens),
    widgets: new Map(),
    createSurface(width, height) {
      const bitmap = createCanvas(width, height);
      return { bitmap, ctx: bitmap.getContext('2d') };
    },
  };
  const { warnings } = drawScreen(canvas, parsed.dashboard, main, assets, 1);
  const ctx = canvas.getContext('2d');
  return {
    warnings,
    pixel: (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data],
  };
}

describe('layer screens', () => {
  it('draw the background layers, the screen, the foreground layers, then the overlays', () => {
    const { pixel, warnings } = draw(
      [
        screen('Race', [square('#FF00FF00', 80)]),
        screen('Back', [square('#FFFF0000', 100)]),
        screen('Front', [square('#FF0000FF', 60)]),
        screen('Pop', [square('#FFFFFFFF', 40)]),
        screen('Pop 2', [square('#FFFFFF00', 20)]),
      ],
      ([, back, front, pop, pop2]) => ({
        below: [layer(back)],
        above: [layer(front), layer(pop), layer(pop2)],
      }),
    );
    expect(warnings).toEqual([]);
    expect(pixel(5, 5)).toEqual(RED);
    expect(pixel(15, 15)).toEqual(GREEN);
    expect(pixel(25, 25)).toEqual(BLUE);
    expect(pixel(35, 35)).toEqual(WHITE);
    expect(pixel(50, 50)).toEqual(YELLOW);
  });

  it('paint the dashboard background once, under everything, and no layer screen’s own', () => {
    const { pixel } = draw(
      [
        screen('Race', [], '#800000FF'),
        screen('Back', [square('#FFFF0000', 20)], '#FF00FF00'),
        screen('Front', [square('#FFFFFFFF', 10)], '#FFFFFF00'),
      ],
      ([, back, front]) => ({ below: [], above: [layer(back), layer(front)] }),
    );
    // Without a background layer the screen paints its own background over the dashboard's.
    expect(pixel(5, 5)).toEqual([0, 0, 128, 255]);
    expect(pixel(42, 42)).toEqual(RED);
    expect(pixel(50, 50)).toEqual(WHITE);
  });

  it('show the background layer under an opaque screen, which paints no background', () => {
    const { pixel, warnings } = draw(
      [
        { ...screen('Race', [square('#FF00FF00', 20)], '#FF0000FF'), Background: 'missing' },
        screen('Back', [square('#FFFF0000', 60)], '#FFFFFF00'),
      ],
      ([, back]) => ({ below: [layer(back)], above: [] }),
    );
    expect(pixel(50, 50)).toEqual(GREEN);
    expect(pixel(25, 25)).toEqual(RED);
    expect(pixel(5, 5)).toEqual(BLACK);
    expect(warnings).toEqual([]);
  });

  it('paint the screen’s background in a static render', () => {
    const { pixel } = draw([screen('Race', [], '#FF0000FF')], () => ({ below: [], above: [] }));
    expect(pixel(50, 50)).toEqual(BLUE);
  });

  it('draw each layer screen with its own computed layer copies', () => {
    const repeated = (color: string) =>
      item('Layer', {
        Name: 'rows',
        Repetitions: 1,
        RepeatTopOffset: 50,
        Childrens: [
          item('RectangleItem', { Left: 0, Top: 0, Width: 10, Height: 10, BackgroundColor: color }),
        ],
      });
    const copies = parse([screen('Copies', [repeated('#FFFFFFFF')])]).screens[0]?.Items?.[0];
    if (copies?.kind !== 'Layer') throw new Error('Missing test layer');
    const copy = copies.props.Childrens ?? [];
    const { pixel } = draw(
      [screen('Race', [repeated('#FF00FF00')]), screen('Pop', [repeated('#FF0000FF')])],
      ([, pop]) => ({ below: [], above: [layer(pop, new Map([['0@2', copy]]))] }),
    );
    // The overlay's second copy is its computed one; the screen's keeps its own children.
    expect(pixel(5, 55)).toEqual(WHITE);
    expect(pixel(5, 5)).toEqual(BLUE);
    expect(pixel(50, 50)).toEqual(BLACK);
  });

  it('draw nothing more without layer screens, as a static render', () => {
    const { pixel } = draw([screen('Race', []), screen('Pop', [square('#FFFFFFFF', 100)])], () => ({
      below: [],
      above: [],
    }));
    expect(pixel(50, 50)).toEqual(BLACK);
  });
});
