import { describe, expect, it } from 'vitest';
import { deflate, innerShape, outerShape, plainShape } from './border-geometry';

const box = { left: 0, top: 0, width: 420, height: 220 };
const tenEverywhere = { topLeft: 10, topRight: 10, bottomRight: 10, bottomLeft: 10 };

describe('outerShape and innerShape', () => {
  // Blumlaut/simhub-dashes@42aac46b, Porsche 992 GT3 Cup/TyreWidget.djson, RectangleItem15:
  // a thick top band with rounded corners.
  const widths = { left: 8, top: 50, right: 8, bottom: 8 };

  it('grows each corner radius by half the width of the side it meets, on the outside', () => {
    expect(outerShape(box, widths, tenEverywhere)).toEqual({
      box,
      topLeft: { x: 14, y: 35 },
      topRight: { x: 14, y: 35 },
      bottomRight: { x: 14, y: 14 },
      bottomLeft: { x: 14, y: 14 },
    });
  });

  it('shrinks them by half the width on the inside, down to a square corner', () => {
    expect(innerShape(box, widths, tenEverywhere)).toEqual({
      box: { left: 8, top: 50, width: 404, height: 162 },
      topLeft: { x: 6, y: 0 },
      topRight: { x: 6, y: 0 },
      bottomRight: { x: 6, y: 6 },
      bottomLeft: { x: 6, y: 6 },
    });
  });

  it('keeps a corner with radius 0 square on the outside, whatever the widths', () => {
    // Blumlaut/simhub-dashes@42aac46b, Porsche 992 GT3 Cup/RightWidget.djson: only the bottom
    // corners are rounded.
    const radii = { topLeft: 0, topRight: 0, bottomRight: 10, bottomLeft: 10 };
    const shape = outerShape({ left: 4, top: 185, width: 257, height: 169 }, widths, radii);
    expect(shape.topLeft).toEqual({ x: 0, y: 0 });
    expect(shape.topRight).toEqual({ x: 0, y: 0 });
    expect(shape.bottomRight).toEqual({ x: 14, y: 14 });
  });

  it('is null inside when the widths cover the whole box', () => {
    const small = { left: 0, top: 0, width: 10, height: 30 };
    expect(innerShape(small, { left: 5, top: 0, right: 5, bottom: 0 }, tenEverywhere)).toBeNull();
    expect(innerShape(small, { left: 0, top: 20, right: 0, bottom: 20 }, tenEverywhere)).toBeNull();
  });
});

describe('plainShape', () => {
  it('uses the radii as they are', () => {
    expect(plainShape(box, { ...tenEverywhere, bottomLeft: 3 }).bottomLeft).toEqual({ x: 3, y: 3 });
  });

  it('splits each side in half between two equal radii too large for it, per axis', () => {
    // Too large in both directions: an ellipse filling the box, not a pill.
    const shape = plainShape(
      { left: 0, top: 0, width: 100, height: 20 },
      {
        topLeft: 100,
        topRight: 100,
        bottomRight: 100,
        bottomLeft: 100,
      },
    );
    for (const corner of [shape.topLeft, shape.topRight, shape.bottomRight, shape.bottomLeft]) {
      expect(corner).toEqual({ x: 50, y: 10 });
    }
  });

  it('splits a side between unequal radii in proportion to them', () => {
    const shape = plainShape(
      { left: 0, top: 0, width: 40, height: 100 },
      {
        topLeft: 60,
        topRight: 20,
        bottomRight: 0,
        bottomLeft: 0,
      },
    );
    // Top: 60 + 20 > 40, split 3:1. Right: 20 + 0 fits. Left: 60 + 0 fits.
    expect(shape.topLeft).toEqual({ x: 30, y: 60 });
    expect(shape.topRight).toEqual({ x: 10, y: 20 });
  });

  it('splits the right side between unequal radii in proportion to them', () => {
    const shape = plainShape(
      { left: 0, top: 0, width: 100, height: 40 },
      { topLeft: 0, topRight: 45, bottomRight: 15, bottomLeft: 0 },
    );
    // Right: 45 + 15 > 40, split 3:1. Top: 45 fits 100. Bottom: 15 fits 100.
    expect(shape.topRight).toEqual({ x: 45, y: 30 });
    expect(shape.bottomRight).toEqual({ x: 15, y: 10 });
  });

  it('splits the bottom side between unequal radii in proportion to them', () => {
    const shape = plainShape(
      { left: 0, top: 0, width: 40, height: 100 },
      { topLeft: 0, topRight: 0, bottomRight: 45, bottomLeft: 15 },
    );
    // Bottom: 45 + 15 > 40, split 3:1. Right: 45 fits 100. Left: 15 fits 100.
    expect(shape.bottomRight).toEqual({ x: 30, y: 45 });
    expect(shape.bottomLeft).toEqual({ x: 10, y: 15 });
  });

  it('splits the left side between unequal radii in proportion to them', () => {
    const shape = plainShape(
      { left: 0, top: 0, width: 100, height: 40 },
      { topLeft: 45, topRight: 0, bottomRight: 0, bottomLeft: 15 },
    );
    // Left: 45 + 15 > 40, split 3:1. Top: 45 fits 100. Bottom: 15 fits 100.
    expect(shape.topLeft).toEqual({ x: 45, y: 30 });
    expect(shape.bottomLeft).toEqual({ x: 15, y: 10 });
  });

  it('does not split radii that exactly fill a side', () => {
    const shape = plainShape(
      { left: 0, top: 0, width: 46, height: 46 },
      {
        topLeft: 23,
        topRight: 23,
        bottomRight: 23,
        bottomLeft: 23,
      },
    );
    expect(shape.topLeft).toEqual({ x: 23, y: 23 });
  });
});

describe('deflate', () => {
  it('removes each width from its side', () => {
    expect(
      deflate(
        { left: 10, top: 20, width: 100, height: 50 },
        { left: 1, top: 2, right: 3, bottom: 4 },
      ),
    ).toEqual({
      left: 11,
      top: 22,
      width: 96,
      height: 44,
    });
  });

  it('never leaves a negative size', () => {
    expect(
      deflate({ left: 0, top: 0, width: 4, height: 4 }, { left: 3, top: 3, right: 3, bottom: 3 }),
    ).toEqual({
      left: 3,
      top: 3,
      width: 0,
      height: 0,
    });
  });
});
