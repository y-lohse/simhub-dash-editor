import { createCanvas, type Canvas, type Image } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import type { Dashboard, Screen } from '../model/dashboard';
import { drawScreen } from './draw-screen';
import type { ScreenAssets } from './render-screen';

const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const BLUE = [0, 0, 255, 255];
const WHITE = [255, 255, 255, 255];

/** 4 × 2: red on the left, clear on the right. */
function picture(): Canvas {
  const canvas = createCanvas(4, 2);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FF0000';
  ctx.fillRect(0, 0, 2, 2);
  return canvas;
}

function draw(screen: Screen, below: Screen[] = []) {
  const canvas = createCanvas(1, 1);
  const dashboard: Dashboard = { BaseWidth: 100, BaseHeight: 100, BackgroundColor: '#FFFFFFFF' };
  const assets: ScreenAssets<Canvas | Image> = {
    fonts: { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() },
    images: new Map([['pic', { bitmap: picture(), size: { width: 4, height: 2 } }]]),
    widgetScreens: new Map(),
    layerCopies: new Map(),
    layerScreens: {
      below: below.map((layer) => ({
        screen: layer,
        widgetScreens: new Map(),
        layerCopies: new Map(),
      })),
      above: [],
    },
    widgets: new Map(),
    createSurface(width, height) {
      const bitmap = createCanvas(width, height);
      return { bitmap, ctx: bitmap.getContext('2d') };
    },
  };
  const { warnings } = drawScreen(canvas, dashboard, screen, assets, 1);
  expect(warnings).toEqual([]);
  const ctx = canvas.getContext('2d');
  return (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data];
}

describe("a screen's background image", () => {
  it('is stretched over the whole screen, over the background colour', () => {
    const pixel = draw({ BackgroundColor: '#FF00FF00', Background: 'pic' });
    for (const y of [2, 50, 97]) {
      expect(pixel(2, y)).toEqual(RED);
      expect(pixel(30, y)).toEqual(RED);
      expect(pixel(70, y)).toEqual(GREEN);
      expect(pixel(97, y)).toEqual(GREEN);
    }
  });

  it('is under the items', () => {
    const pixel = draw({
      BackgroundColor: '#FF00FF00',
      Background: 'pic',
      Items: [
        {
          kind: 'RectangleItem',
          props: {
            $type:
              'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.RectangleItem, SimHub.Plugins',
            Visible: true,
            Left: 0,
            Top: 0,
            Width: 10,
            Height: 10,
            BackgroundColor: '#FF0000FF',
          },
        },
      ],
    });
    expect(pixel(5, 5)).toEqual(BLUE);
  });

  it('is not painted over a background layer, nor on the layer screen', () => {
    const pixel = draw({ Background: 'pic', BackgroundColor: '#FF00FF00' }, [
      { Background: 'pic', BackgroundColor: '#FF0000FF' },
    ]);
    expect(pixel(2, 50)).toEqual(WHITE);
    expect(pixel(97, 50)).toEqual(WHITE);
  });
});
