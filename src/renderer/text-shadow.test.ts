import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { TextItemProps } from '../model/dashboard';
import { renderScreen } from './render-screen';
import { NO_WIDGETS } from './test-fixtures/no-widgets';
import { drawText, type TextFonts } from './text-item';

const TEXT = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins';
const FONTS: TextFonts = {
  families: new Map([['turret road', 'Turret Road']]),
  simhubNames: new Map(),
  lineMetrics: new Map([['turret road', { baseline: 0.85, lineSpacing: 1.093 }]]),
};
const WIDTH = 240;
const HEIGHT = 160;
const BOX = { left: 0, top: 0, width: WIDTH, height: HEIGHT };

beforeAll(() => {
  GlobalFonts.registerFromPath(
    fileURLToPath(new URL('../model/test-fixtures/TurretRoad-Regular.ttf', import.meta.url)),
    'Turret Road',
  );
});

const createSurface = vi.fn((width: number, height: number) => {
  const bitmap = createCanvas(width, height);
  return { ctx: bitmap.getContext('2d'), bitmap };
});

type Matrix = [number, number, number, number, number, number];

/** A white "I" in the middle of a black canvas, with a red shadow unless `props` says otherwise. */
function draw(
  props: Partial<TextItemProps>,
  { box = BOX, transform }: { box?: typeof BOX; transform?: Matrix } = {},
) {
  const ctx = createCanvas(WIDTH, HEIGHT).getContext('2d');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  if (transform !== undefined) ctx.setTransform(...transform);
  const warnings: string[] = [];
  createSurface.mockClear();
  drawText(
    ctx,
    box,
    {
      $type: TEXT,
      Font: 'Turret Road',
      FontSize: 30,
      Text: 'I',
      HorizontalAlignment: 1,
      VerticalAlignment: 1,
      ShadowColor: '#FFFF0000',
      ...props,
    },
    { fonts: FONTS, createSurface },
    'TextItem "t"',
    warnings,
  );
  const { data } = ctx.getImageData(0, 0, WIDTH, HEIGHT);
  const at = (x: number, y: number) =>
    [...data.slice((y * WIDTH + x) * 4, (y * WIDTH + x) * 4 + 3)] as const;
  /** The bounds and horizontal spread of the pixels weighted by `weight`. */
  const measure = (weight: (rgb: readonly number[]) => number) => {
    let [total, sumX, sumY, sumXX] = [0, 0, 0, 0];
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const w = weight(at(x, y));
        total += w;
        sumX += w * x;
        sumY += w * y;
        sumXX += w * x * x;
      }
    }
    const x = sumX / total;
    return { total, x, y: sumY / total, variance: sumXX / total - x * x };
  };
  return {
    warnings,
    at,
    data,
    text: () => measure(([, g = 0]) => g),
    shadow: () => measure(([r = 0, g = 0]) => Math.max(0, r - g)),
  };
}

/** Where the shadow lies from the text. */
function offset(props: Partial<TextItemProps>, transform?: Matrix) {
  const drawn = draw(props, { transform });
  const text = drawn.text();
  const shadow = drawn.shadow();
  return [Math.round(shadow.x - text.x), Math.round(shadow.y - text.y)];
}

describe('text shadow', () => {
  it.each([
    [0, 40, 0],
    [90, 0, -40],
    [180, -40, 0],
    [270, 0, 40],
    [315, 28, 28],
  ])('falls towards ShadowDirection %s, ShadowDepth away', (ShadowDirection, dx, dy) => {
    expect(offset({ ShadowDepth: 40, ShadowDirection })).toEqual([dx, dy]);
  });

  it('falls to the bottom right without ShadowDirection', () => {
    expect(offset({ ShadowDepth: 40 })).toEqual([28, 28]);
    expect(offset({ ShadowDepth: 20 })).toEqual([14, 14]);
  });

  it('draws the text as without a shadow, over it', () => {
    const plain = draw({});
    const { text } = draw({ ShadowDepth: 40 });
    expect(text().total).toBe(plain.text().total);
    expect(createSurface).toHaveBeenCalled();
  });

  it('draws no shadow without ShadowDepth and ShadowBlur', () => {
    const drawn = draw({ ShadowColor: '#FFFF0000', ShadowDirection: 0 });
    expect(createSurface).not.toHaveBeenCalled();
    expect(drawn.shadow().total).toBe(0);
  });

  it.each([
    [undefined, [55, 55, 55]],
    ['#FF50583E', [20, 25, 12]],
    ['#FFFF0000', [255, 0, 0]],
    // Alpha is not used.
    ['#20FF0000', [255, 0, 0]],
  ])('draws ShadowColor %s as linear light without alpha', (ShadowColor, rgb) => {
    // A block, so that there are pixels the shadow covers whole.
    const drawn = draw({
      Text: '█',
      FontSize: 60,
      ShadowColor,
      ShadowDepth: 80,
      ShadowDirection: 0,
    });
    const counts = new Map<string, number>();
    for (let x = 140; x < WIDTH; x++) {
      for (let y = 0; y < HEIGHT; y++) {
        const key = drawn.at(x, y).join();
        if (key !== '0,0,0') counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    const [most] = [...counts].sort((one, other) => other[1] - one[1])[0] ?? [];
    expect(most).toBe(rgb.join());
  });

  it('blurs with a standard deviation of a third of ShadowBlur', () => {
    const spread = (ShadowBlur: number) =>
      draw({ ShadowDepth: 60, ShadowDirection: 0, ShadowBlur }).shadow();
    const sharp = spread(0);
    const blurred = spread(30);
    // The variances add up: 10² px².
    expect(blurred.variance - sharp.variance).toBeGreaterThan(85);
    expect(blurred.variance - sharp.variance).toBeLessThan(115);
    expect(Math.round(blurred.x)).toBe(Math.round(sharp.x));
  });

  it('draws a glow around the text with ShadowBlur alone', () => {
    const drawn = draw({ ShadowBlur: 30, ShadowColor: '#FFFF0000' });
    const text = drawn.text();
    const shadow = drawn.shadow();
    expect(shadow.total).toBeGreaterThan(0);
    expect(Math.abs(shadow.x - text.x)).toBeLessThan(1.5);
    expect(Math.abs(shadow.y - text.y)).toBeLessThan(1.5);
  });

  it('blurs into view from a text just outside the canvas', () => {
    const props = { Text: '█', FontSize: 60, ShadowBlur: 60 };
    const channel = (drawn: ReturnType<typeof draw>, x: number, index: number) =>
      drawn.at(x, 80)[index] ?? 0;
    const whole = draw(props);
    const right = Math.max(
      ...Array.from({ length: WIDTH }, (_, x) => (channel(whole, x, 1) > 0 ? x : 0)),
    );
    const outside = draw(props, { transform: [1, 0, 0, 1, -(right + 2), 0] });
    expect(outside.text().total).toBe(0);
    expect(channel(outside, 0, 0)).toBeGreaterThan(40);
    expect(Math.abs(channel(outside, 0, 0) - channel(whole, right + 2, 0))).toBeLessThan(4);
  });

  it('takes a ShadowBlur below 0 as 0, and one above 100 as 100', () => {
    expect(draw({ ShadowBlur: -5 }).shadow().total).toBe(0);
    expect(draw({ ShadowDepth: 40, ShadowBlur: -5 }).data).toEqual(draw({ ShadowDepth: 40 }).data);
    expect(draw({ ShadowBlur: 1000 }).data).toEqual(draw({ ShadowBlur: 100 }).data);
  });

  it('turns and scales with the item', () => {
    // A quarter turn clockwise about (120, 80): to the right becomes down.
    expect(offset({ ShadowDepth: 40, ShadowDirection: 0 }, [0, 1, -1, 0, 200, -40])).toEqual([
      0, 40,
    ]);
    const twice: Matrix = [2, 0, 0, 2, -120, -80];
    expect(offset({ ShadowDepth: 20, ShadowDirection: 0 }, twice)).toEqual([40, 0]);
    const spread = (ShadowBlur: number) =>
      draw({ ShadowDepth: 30, ShadowDirection: 0, ShadowBlur }, { transform: twice }).shadow()
        .variance;
    // A standard deviation of 5 base pixels is 10 canvas pixels.
    expect(spread(15) - spread(0)).toBeGreaterThan(85);
    expect(spread(15) - spread(0)).toBeLessThan(115);
  });

  it('lies under all equal-width characters, not only its own', () => {
    const props = {
      Text: '██',
      UseMonospacedText: true,
      CharWidth: 40,
      FontSize: 40,
      ShadowDepth: 40,
      ShadowDirection: 180,
    };
    const drawn = draw(props);
    const plain = draw({ ...props, ShadowDepth: 0 });
    // The second character's shadow falls on the first, which stays white.
    expect(drawn.text().total).toBe(plain.text().total);
    expect(drawn.shadow().total).toBeGreaterThan(0);
    expect(drawn.shadow().x).toBeLessThan(drawn.text().x - 40);
  });

  it('is cut where text that does not fit is cut, and cast by what is cut off', () => {
    const narrow = { left: 60, top: 0, width: 80, height: HEIGHT };
    const props = {
      Text: 'IIIIIIIIIIIIIIIIIIII',
      HorizontalAlignment: 0,
      ShadowDepth: 50,
      ShadowDirection: 180,
    };
    const cut = draw(props, { box: narrow });
    const whole = draw(props, { box: { ...narrow, width: 180 } });
    for (let x = 0; x < WIDTH; x++) {
      for (let y = 0; y < HEIGHT; y++) {
        const inside = x >= 60 && x < 140;
        expect(cut.at(x, y)).toEqual(inside ? whole.at(x, y) : [0, 0, 0]);
      }
    }
    expect(cut.shadow().total).toBeGreaterThan(0);
  });

  it('fades and turns with the rest of the item', () => {
    const render = (Opacity: number, Rotation: number) => {
      const ctx = createCanvas(WIDTH, HEIGHT).getContext('2d');
      renderScreen(
        ctx,
        { width: WIDTH, height: HEIGHT },
        { BaseWidth: WIDTH, BaseHeight: HEIGHT, BackgroundColor: '#FF000000' },
        {
          BackgroundColor: '#FF000000',
          Items: [
            {
              kind: 'TextItem',
              props: {
                $type: TEXT,
                Left: 40,
                Top: 0,
                Width: 160,
                Height: 160,
                Visible: true,
                Opacity,
                Rotation,
                Font: 'Turret Road',
                Text: '█',
                FontSize: 30,
                HorizontalAlignment: 1,
                VerticalAlignment: 1,
                ShadowDepth: 50,
                ShadowDirection: 0,
                ShadowColor: '#FFFF0000',
              },
            },
          ],
        },
        { ...NO_WIDGETS, images: new Map(), fonts: FONTS, createSurface },
      );
      return (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)];
    };
    expect(render(100, 0)(170, 80)).toEqual([255, 0, 0]);
    expect(render(50, 0)(170, 80)).toEqual([128, 0, 0]);
    // A quarter turn clockwise: the shadow to the right is now below.
    const turned = render(100, 90);
    expect(turned(120, 130)).toEqual([255, 0, 0]);
    expect(turned(170, 80)).toEqual([0, 0, 0]);
  });

  it('warns about an invalid ShadowColor and draws the text alone', () => {
    const drawn = draw({ ShadowColor: 'red', ShadowDepth: 40 });
    expect(drawn.warnings).toEqual([
      'TextItem "t" has an invalid ShadowColor "red"; no shadow is drawn.',
    ]);
    expect(drawn.shadow().total).toBe(0);
    expect(drawn.text().total).toBeGreaterThan(0);
  });
});
