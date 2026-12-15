import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import type { BorderStyle } from '../model/dashboard';
import { drawItemBox, type BoxProperties } from './item-box';

const BLACK = [0, 0, 0, 255];
const RED = [255, 0, 0, 255];
const BLUE = [0, 0, 255, 255];
const GREEN = [0, 255, 0, 255];
const WHITE = [255, 255, 255, 255];

function draw(
  props: BoxProperties,
  box = { left: 10, top: 10, width: 40, height: 30 },
  content: (ctx: SKRSContext2D) => void = () => undefined,
) {
  const ctx = createCanvas(80, 80).getContext('2d');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 80, 80);
  const warnings: string[] = [];
  drawItemBox(ctx, box, props, 'RectangleItem "r"', warnings, () => {
    content(ctx);
  });
  const pixel = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data];
  return { pixel, warnings };
}

function border(style: BorderStyle): BoxProperties {
  return { BackgroundColor: '#FF0000FF', BorderStyle: style };
}

describe('drawItemBox', () => {
  it('fills the box with BackgroundColor', () => {
    const { pixel, warnings } = draw({ BackgroundColor: '#FF0000FF' });
    expect(pixel(10, 10)).toEqual(BLUE);
    expect(pixel(49, 39)).toEqual(BLUE);
    expect(pixel(9, 10)).toEqual(BLACK);
    expect(pixel(50, 39)).toEqual(BLACK);
    expect(warnings).toEqual([]);
  });

  it('paints nothing without BackgroundColor, which is transparent', () => {
    const { pixel, warnings } = draw({});
    expect(pixel(20, 20)).toEqual(BLACK);
    expect(warnings).toEqual([]);
  });

  it('draws each side inside the box, as wide as its own width', () => {
    const { pixel } = draw(
      border({
        BorderColor: '#FFFF0000',
        BorderLeft: 4,
        BorderTop: 1,
        BorderRight: 0,
        BorderBottom: 2,
      }),
    );
    expect(pixel(9, 20)).toEqual(BLACK);
    expect(pixel(10, 20)).toEqual(RED);
    expect(pixel(13, 20)).toEqual(RED);
    expect(pixel(14, 20)).toEqual(BLUE);
    expect(pixel(30, 10)).toEqual(RED);
    expect(pixel(30, 11)).toEqual(BLUE);
    expect(pixel(49, 20)).toEqual(BLUE);
    expect(pixel(30, 37)).toEqual(BLUE);
    expect(pixel(30, 38)).toEqual(RED);
    expect(pixel(30, 39)).toEqual(RED);
    expect(pixel(30, 40)).toEqual(BLACK);
  });

  it('draws the border white when BorderColor is omitted', () => {
    const { pixel } = draw(
      border({ BorderTop: 2, BorderBottom: 2, BorderLeft: 2, BorderRight: 2 }),
    );
    expect(pixel(11, 20)).toEqual(WHITE);
  });

  it('keeps the background under a translucent border', () => {
    const { pixel } = draw(border({ BorderColor: '#80FF0000', BorderLeft: 4 }));
    const [r, g, b] = pixel(11, 20);
    expect(r).toBeGreaterThan(100);
    expect(g).toBe(0);
    expect(b).toBeGreaterThan(100);
  });

  it('draws the content inside the border widths, under the border', () => {
    const { pixel } = draw(
      border({ BorderColor: '#FFFF0000', BorderLeft: 4 }),
      undefined,
      (ctx) => {
        ctx.fillStyle = '#00FF00';
        ctx.fillRect(0, 0, 80, 80);
      },
    );
    expect(pixel(5, 20)).toEqual(BLACK);
    expect(pixel(12, 20)).toEqual(RED);
    expect(pixel(14, 20)).toEqual(GREEN);
    expect(pixel(49, 39)).toEqual(GREEN);
    expect(pixel(50, 39)).toEqual(BLACK);
  });

  it('shows the background, not the content, under a translucent border', () => {
    const { pixel } = draw(
      border({ BorderColor: '#80FF0000', BorderLeft: 4, RadiusBottomRight: 10 }),
      undefined,
      (ctx) => {
        ctx.fillStyle = '#00FF00';
        ctx.fillRect(0, 0, 80, 80);
      },
    );
    const [r, g, b] = pixel(11, 20);
    expect(r).toBeGreaterThan(100);
    expect(g).toBe(0);
    expect(b).toBeGreaterThan(100);
    expect(pixel(14, 20)).toEqual(GREEN);
  });

  it('rounds the background with the radii alone, not the border band', () => {
    // Top: outer corners 80 + 40 / 2 and 80 share 80 px as 44.4 and 35.6; the background's
    // two 80s share it as 40 and 40. At y 4.5 the background stops at x 58.4, the outer shape at 60.8.
    const { pixel } = draw(
      border({ BorderColor: '#80FF0000', BorderLeft: 40, RadiusTopLeft: 80, RadiusTopRight: 80 }),
      { left: 0, top: 0, width: 80, height: 40 },
    );
    expect(pixel(59, 4)).toEqual(BLACK);
    expect(pixel(56, 4)).toEqual(BLUE);
  });

  it('rounds the background corners', () => {
    const { pixel } = draw({
      BackgroundColor: '#FF0000FF',
      BorderStyle: { RadiusTopLeft: 10, RadiusBottomRight: 10 },
    });
    expect(pixel(10, 10)).toEqual(BLACK);
    expect(pixel(49, 39)).toEqual(BLACK);
    expect(pixel(49, 10)).toEqual(BLUE);
    expect(pixel(10, 39)).toEqual(BLUE);
    expect(pixel(20, 20)).toEqual(BLUE);
  });

  it('clips the content to the rounded outer shape', () => {
    const { pixel } = draw({ BorderStyle: { RadiusTopLeft: 10 } }, undefined, (ctx) => {
      ctx.fillStyle = '#00FF00';
      ctx.fillRect(0, 0, 80, 80);
    });
    expect(pixel(10, 10)).toEqual(BLACK);
    expect(pixel(10, 39)).toEqual(GREEN);
  });

  it('rounds a corner between a thick and a thin side as an ellipse, square inside', () => {
    // Blumlaut/simhub-dashes@42aac46b, Porsche 992 GT3 Cup/TyreWidget.djson, RectangleItem15.
    // Outer top-left corner: 14 wide, 35 tall.
    const { pixel } = draw(
      border({
        BorderColor: '#FFFF0000',
        BorderTop: 50,
        BorderBottom: 8,
        BorderLeft: 8,
        BorderRight: 8,
        RadiusTopLeft: 10,
        RadiusTopRight: 10,
        RadiusBottomLeft: 10,
        RadiusBottomRight: 10,
      }),
      { left: 0, top: 0, width: 80, height: 80 },
    );
    // A circular 14 px corner would cover (6, 2); the ellipse does not.
    expect(pixel(6, 2)).toEqual(BLACK);
    expect(pixel(13, 2)).toEqual(RED);
    expect(pixel(1, 34)).toEqual(RED);
    // The band's inner corner is square: the background reaches into it.
    expect(pixel(8, 50)).toEqual(BLUE);
    expect(pixel(7, 50)).toEqual(RED);
    expect(pixel(8, 49)).toEqual(RED);
  });

  it('warns and draws no border for a negative width', () => {
    const { pixel, warnings } = draw(
      border({ BorderColor: '#FFFF0000', BorderLeft: 4, BorderTop: -1 }),
    );
    expect(pixel(11, 20)).toEqual(BLUE);
    expect(warnings).toEqual([
      'RectangleItem "r" has a negative border width; like SimHub, no border is drawn.',
    ]);
  });

  it('warns and rounds no corner for a negative radius', () => {
    const { pixel, warnings } = draw(border({ RadiusTopLeft: 10, RadiusTopRight: -2 }));
    expect(pixel(10, 10)).toEqual(BLUE);
    expect(warnings).toEqual([
      'RectangleItem "r" has a negative corner radius; like SimHub, no corner is rounded.',
    ]);
  });

  it('warns about an invalid colour and paints none', () => {
    const { pixel, warnings } = draw({
      BackgroundColor: 'blue',
      BorderStyle: { BorderColor: 'red', BorderLeft: 4 },
    });
    expect(pixel(11, 20)).toEqual(BLACK);
    expect(pixel(20, 20)).toEqual(BLACK);
    expect(warnings).toEqual([
      'RectangleItem "r" has an invalid BackgroundColor "blue"; none is painted.',
      'RectangleItem "r" has an invalid BorderStyle.BorderColor "red"; none is painted.',
    ]);
  });
});
