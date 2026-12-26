import { createCanvas, loadImage, type Canvas, type Image } from '@napi-rs/canvas';
import { beforeAll, describe, expect, it } from 'vitest';
import type { EllipseItemProps } from '../model/dashboard';
import type { LoadedImage } from './images';
import { renderScreen, type ScreenAssets } from './render-screen';
import { createTestSurface } from './test-fixtures/create-test-surface';
import { NO_WIDGETS } from './test-fixtures/no-widgets';

const BLACK = [0, 0, 0, 255];
const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const BLUE = [0, 0, 255, 255];
const WHITE = [255, 255, 255, 255];
const BASE = { width: 200, height: 100 };

// Red left half, see-through right half.
let half: LoadedImage<Image>;
beforeAll(async () => {
  const canvas = createCanvas(10, 10);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ff0000';
  ctx.fillRect(0, 0, 5, 10);
  half = {
    bitmap: await loadImage(canvas.toBuffer('image/png')),
    size: { width: 10, height: 10 },
  };
});

function render(props: Partial<EllipseItemProps>) {
  const ctx = createCanvas(BASE.width, BASE.height).getContext('2d');
  const assets: ScreenAssets<Image | Canvas> = {
    fonts: { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() },
    images: new Map([['half', half]]),
    ...NO_WIDGETS,
    createSurface: createTestSurface,
  };
  const { warnings } = renderScreen(
    ctx,
    BASE,
    { BaseWidth: BASE.width, BaseHeight: BASE.height, BackgroundColor: '#FF000000' },
    {
      BackgroundColor: '#FF000000',
      Items: [
        {
          kind: 'EllipseItem',
          props: {
            $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.EllipseItem, SimHub.Plugins',
            Name: 'e',
            Visible: true,
            Left: 20,
            Top: 10,
            Width: 160,
            Height: 80,
            FillColor: '#FF0000FF',
            EllipseColor: '#FFFFFFFF',
            EllipseThickness: 0,
            EllipseBackgroundImage: 'half',
            ...props,
          },
        },
      ],
    },
    assets,
  );
  const pixel = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data];
  return { pixel, warnings };
}

describe('EllipseBackgroundImage', () => {
  it('is stretched over the ellipse and clipped to it, over the fill', () => {
    const { pixel, warnings } = render({});
    // Stretched: the red half reaches the middle of the 160 wide box, from its left end.
    expect([pixel(22, 50), pixel(88, 50), pixel(112, 50)]).toEqual([RED, RED, BLUE]);
    // Stretched over the height too, and cut off at the corners of the box.
    expect([pixel(88, 12), pixel(88, 87), pixel(23, 13)]).toEqual([RED, RED, BLACK]);
    expect(warnings).toEqual([]);
  });

  it('is drawn over a see-through fill on the background', () => {
    const { pixel } = render({ FillColor: '#00FFFFFF' });
    expect([pixel(60, 50), pixel(140, 50)]).toEqual([RED, BLACK]);
  });

  it('takes the box less half the thickness on each side, under the outline', () => {
    const { pixel } = render({ EllipseThickness: 20 });
    // The ellipse's edge spans 30..170 and 20..80, so its own middle is at 100 still.
    expect([pixel(25, 50), pixel(45, 50), pixel(88, 50), pixel(112, 50)]).toEqual([
      WHITE,
      RED,
      RED,
      BLUE,
    ]);
    expect([pixel(100, 15), pixel(100, 85)]).toEqual([WHITE, WHITE]);
  });

  it('is not drawn when it names none', () => {
    expect(render({ EllipseBackgroundImage: 'None' }).pixel(60, 50)).toEqual(BLUE);
    const missing = render({ EllipseBackgroundImage: 'gone' });
    expect(missing.pixel(60, 50)).toEqual(BLUE);
    expect(missing.warnings).toHaveLength(1);
    expect(missing.pixel(100, 50)).not.toEqual(GREEN);
  });
});
