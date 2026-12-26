import { readFileSync } from 'node:fs';
import { createCanvas, loadImage, type Canvas, type Image, type SvgCanvas } from '@napi-rs/canvas';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ImageItemProps, Item } from '../model/dashboard';
import { rotationAboutCentre } from './geometry';
import type { LoadedImage } from './images';
import { renderScreen } from './render-screen';
import { createTestSurface } from './test-fixtures/create-test-surface';
import { NO_WIDGETS } from './test-fixtures/no-widgets';

// 4 × 2: the left half is red over green, the right half blue over transparent.
const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const BLUE = [0, 0, 255, 255];
const BLACK = [0, 0, 0, 255];
const GREY = [128, 128, 128, 255];
const MAGENTA = [255, 0, 255, 255];

let images: ReadonlyMap<string, LoadedImage<Image>>;
beforeAll(async () => {
  const bytes = readFileSync(new URL('./test-fixtures/image-4x2.png', import.meta.url));
  const bitmap = await loadImage(bytes);
  images = new Map([
    ['quads', { bitmap, size: { width: 4, height: 2 } }],
    // As Images describes a 72 dpi file of these pixels: 4 × 96/72, 2 × 96/72, rounded down.
    ['72 dpi', { bitmap, size: { width: 5, height: 2 } }],
    ['no size', { bitmap, size: null }],
  ]);
});

function imageItem(name: string, props: Partial<ImageItemProps> = {}): Item {
  return {
    kind: 'ImageItem',
    props: {
      $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.ImageItem, SimHub.Plugins',
      Name: name,
      Visible: true,
      Image: 'quads',
      AutoSize: false,
      Left: 10,
      Top: 10,
      Width: 40,
      Height: 20,
      ...props,
    },
  };
}

/** Adds keys the model does not declare, as a parsed file would hold them. */
function withKeys(item: Item, keys: Record<string, unknown>): Item {
  Object.assign(item.props, keys);
  return item;
}

interface DrawImageCall {
  args: number[];
  globalAlpha: number;
  transform: number[];
}

function render(items: Item[]) {
  const ctx = createCanvas(200, 100).getContext('2d');
  const drawImage = ctx.drawImage.bind(ctx);
  const drawn: DrawImageCall[] = [];
  vi.spyOn(ctx, 'drawImage').mockImplementation(
    (image: Image | Canvas | SvgCanvas, dx: number, dy: number, dw: number, dh: number) => {
      const m = ctx.getTransform();
      drawn.push({
        args: [dx, dy, dw, dh],
        globalAlpha: ctx.globalAlpha,
        transform: [m.a, m.b, m.c, m.d, m.e, m.f],
      });
      drawImage(image, dx, dy, dw, dh);
    },
  );
  const placeholders = vi.spyOn(ctx, 'strokeRect');
  const { warnings } = renderScreen(
    ctx,
    { width: 200, height: 100 },
    { BaseWidth: 200, BaseHeight: 100, BackgroundColor: '#FF000000' },
    { BackgroundColor: '#FF000000', Items: items },
    {
      fonts: { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() },
      images,
      ...NO_WIDGETS,
      createSurface: createTestSurface,
    },
  );
  const pixel = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data];
  return { drawn, placeholders: placeholders.mock.calls, warnings, pixel };
}

describe('ImageItem', () => {
  it('stretches the image to its box with AutoSize false, aspect ratio not kept', () => {
    const { drawn, pixel, warnings } = render([imageItem('stretched')]);
    expect(drawn.map((call) => call.args)).toEqual([[10, 10, 40, 20]]);
    // Each image pixel covers 10 × 10 base pixels; sampled at the centre of each.
    expect(pixel(15, 15)).toEqual(RED);
    expect(pixel(15, 25)).toEqual(GREEN);
    expect(pixel(45, 15)).toEqual(BLUE);
    expect(pixel(45, 25)).toEqual(BLACK);
    expect(warnings).toEqual([]);
  });

  it('paints BackgroundColor behind the image, through its transparent pixels, without tinting it', () => {
    const { pixel } = render([imageItem('backed', { BackgroundColor: '#FF808080' })]);
    expect(pixel(45, 25)).toEqual(GREY);
    expect(pixel(15, 15)).toEqual(RED);
    expect(pixel(45, 15)).toEqual(BLUE);
  });

  it('with AutoSize, draws the image at its size × AutoSizeScale at Left/Top, whatever the box says', () => {
    const { drawn, pixel } = render([
      imageItem('scaled', {
        AutoSize: true,
        AutoSizeScale: 5,
        Width: 120,
        Height: 80,
        BackgroundColor: '#FF808080',
      }),
    ]);
    expect(drawn.map((call) => call.args)).toEqual([[10, 10, 20, 10]]);
    // The background shows through the transparent quarter, and covers only the drawn 20 × 10,
    // not the written 120 × 80.
    expect(pixel(25, 18)).toEqual(GREY);
    expect(pixel(30, 12)).toEqual(BLACK);
    expect(pixel(12, 20)).toEqual(BLACK);
  });

  it('with AutoSize and no AutoSizeScale, draws the image at its own size', () => {
    const { drawn, pixel } = render([
      imageItem('natural', { AutoSize: true, Left: 20, Top: 30, Width: 64, Height: 64 }),
    ]);
    expect(drawn.map((call) => call.args)).toEqual([[20, 30, 4, 2]]);
    expect(pixel(21, 30)).toEqual(RED);
    expect(pixel(21, 31)).toEqual(GREEN);
    expect(pixel(23, 30)).toEqual(BLUE);
    expect(pixel(24, 30)).toEqual(BLACK);
    expect(pixel(21, 32)).toEqual(BLACK);
  });

  it("with AutoSize, sizes the image by Images' Width and Height, not by its pixels", () => {
    const { drawn, warnings } = render([
      imageItem('72 dpi', { Image: '72 dpi', AutoSize: true, AutoSizeScale: 10 }),
    ]);
    expect(drawn.map((call) => call.args)).toEqual([[10, 10, 50, 20]]);
    expect(warnings).toEqual([]);
  });

  it('with AutoSize, sizes the image by its pixels, with a warning, when Images gives no size', () => {
    const { drawn, warnings } = render([
      imageItem('unsized', { Image: 'no size', AutoSize: true, AutoSizeScale: 10 }),
    ]);
    expect(drawn.map((call) => call.args)).toEqual([[10, 10, 40, 20]]);
    expect(warnings).toEqual([
      `ImageItem "unsized" has AutoSize, but Images gives no Width and Height for "no size"; it is sized by the image's pixels.`,
    ]);
  });

  it('turns about the centre of the box it is drawn in, the AutoSize one included', () => {
    const { drawn } = render([
      imageItem('turned', { Rotation: 90 }),
      imageItem('turned auto', { AutoSize: true, AutoSizeScale: 5, Rotation: 180 }),
    ]);
    const [turned, auto] = drawn;
    const expected = [
      rotationAboutCentre({ left: 10, top: 10, width: 40, height: 20 }, 90),
      // 4 × 2 × 5, not the written 40 × 20.
      rotationAboutCentre({ left: 10, top: 10, width: 20, height: 10 }, 180),
    ];
    [turned, auto].forEach((call, index) => {
      const m = expected[index];
      [m?.a, m?.b, m?.c, m?.d, m?.e, m?.f].forEach((value, i) => {
        expect(call?.transform[i]).toBeCloseTo(value ?? NaN, 5);
      });
    });
  });

  it('draws the image under the item Opacity', () => {
    const { pixel } = render([imageItem('faded', { Opacity: 50, BackgroundColor: '#FFCC3430' })]);
    expect(pixel(45, 15)).toEqual([0, 0, 128, 255]);
    expect(pixel(45, 25)).toEqual([102, 26, 24, 255]);
  });

  it('draws a placeholder in the written box, with a warning, when its image is not loaded', () => {
    const { drawn, placeholders, pixel, warnings } = render([
      imageItem('missing', { Image: 'nowhere', AutoSize: true, BackgroundColor: '#FF808080' }),
    ]);
    expect(drawn).toEqual([]);
    expect(placeholders).toEqual([[10.5, 10.5, 39, 19]]);
    expect(pixel(10, 20)).toEqual(MAGENTA);
    expect(pixel(45, 25)).toEqual(GREY);
    expect(warnings).toEqual([
      `ImageItem "missing" shows image "nowhere", which is not loaded (see the dashboard's warnings); a placeholder is drawn.`,
    ]);
  });

  it('names the keys the editor does not know in one warning', () => {
    // Keys SimHub files may hold that the model does not declare.
    const unknown = { UseFillColor: true, SomeFilter: 1 };
    const { drawn, warnings } = render([withKeys(imageItem('filtered'), unknown)]);
    expect(drawn).toHaveLength(1);
    expect(warnings).toEqual([
      'ImageItem "filtered" has keys the editor does not know (UseFillColor, SomeFilter); any effect they have is not drawn.',
    ]);
  });

  it('does not warn about declared keys, keys without effect on the drawing, or blur and skew', () => {
    const undeclared = {
      IsFreezed: true,
      Sid: 3,
      Id: '5316b127-79f7-487f-84ba-21c77ac5c7df',
      OriginalName: 'Image',
      Behavior: {},
      IsEffectiveDelayConstrainer: false,
      BlurRadius: 5,
      SkewAngleX: 10,
      SkewAngleY: 10,
    };
    const { warnings } = render([
      withKeys(
        imageItem('plain', {
          Opacity: 100,
          Rotation: 0,
          BlinkEnabled: false,
          BlinkDelay: 250,
          BlinkPhasisInverted: false,
          RenderingSkip: 0,
          MinimumRefreshIntervalMS: 0,
          BackgroundColor: '#00FFFFFF',
          BorderStyle: {},
          Bindings: {},
          AutoSizeScale: 1,
        }),
        undeclared,
      ),
    ]);
    expect(warnings).toEqual([]);
  });

  it('warns once per item about unknown keys, however many copies are drawn', () => {
    const layer: Item = {
      kind: 'Layer',
      props: {
        $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.Layer, SimHub.Plugins',
        Visible: true,
        Repetitions: 3,
        Childrens: [
          withKeys(imageItem('twin'), { SomeFilter: 1 }),
          withKeys(imageItem('twin'), { SomeFilter: 1 }),
        ],
      },
    };
    const warning =
      'ImageItem "twin" has keys the editor does not know (SomeFilter); any effect they have is not drawn.';
    for (let frame = 0; frame < 2; frame++) {
      const { drawn, warnings } = render([layer]);
      expect(drawn).toHaveLength(8);
      expect(warnings).toEqual([warning, warning]);
    }
  });

  it('draws only the background and border, with a warning, when it has no Image', () => {
    const { drawn, placeholders, pixel, warnings } = render([
      imageItem('empty', { Image: '', BackgroundColor: '#FF808080' }),
      imageItem('absent', { Image: undefined, Left: 100 }),
    ]);
    expect(drawn).toEqual([]);
    expect(placeholders).toEqual([]);
    expect(pixel(10, 10)).toEqual(GREY);
    expect(warnings).toEqual([
      'ImageItem "empty" has no Image; only its background and border are drawn.',
      'ImageItem "absent" has no Image; only its background and border are drawn.',
    ]);
  });

  it('stretches the image, with a warning, when AutoSize is absent', () => {
    const { drawn, warnings } = render([imageItem('no AutoSize', { AutoSize: undefined })]);
    expect(drawn.map((call) => call.args)).toEqual([[10, 10, 40, 20]]);
    expect(warnings).toEqual([
      'ImageItem "no AutoSize" has no AutoSize; its image is stretched to its box.',
    ]);
  });
});
