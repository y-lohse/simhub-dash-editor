import { describe, expect, it } from 'vitest';
import { backingSize, fitScale, rotationAboutCentre, unionBox, type Matrix } from './geometry';

function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
}

function expectPoint(actual: [number, number], expected: [number, number]) {
  expect(actual[0]).toBeCloseTo(expected[0], 9);
  expect(actual[1]).toBeCloseTo(expected[1], 9);
}

describe('rotationAboutCentre', () => {
  const box = { left: 0, top: 0, width: 100, height: 50 };

  it('turns 90° clockwise about the centre (50, 25)', () => {
    const m = rotationAboutCentre(box, 90);
    expectPoint(apply(m, 50, 25), [50, 25]);
    // Top-left is 50 left and 25 above the centre; clockwise it ends 25 right and 50 above.
    expectPoint(apply(m, 0, 0), [75, -25]);
    expectPoint(apply(m, 100, 0), [75, 75]);
    expectPoint(apply(m, 0, 50), [25, -25]);
  });

  it('turns 180° in place for an off-origin box', () => {
    const m = rotationAboutCentre({ left: 782, top: 462, width: 156, height: 36 }, 180);
    expectPoint(apply(m, 782, 462), [938, 498]);
    expectPoint(apply(m, 938, 498), [782, 462]);
  });

  it('turns -90° counter-clockwise', () => {
    const m = rotationAboutCentre(box, -90);
    expectPoint(apply(m, 0, 0), [25, 75]);
  });
});

describe('unionBox', () => {
  it('is null for no boxes', () => {
    expect(unionBox([])).toBeNull();
  });

  it('covers every box', () => {
    expect(
      unionBox([
        { left: 10, top: 20, width: 30, height: 40 },
        { left: 0, top: 50, width: 5, height: 20 },
        { left: 35, top: 25, width: 20, height: 5 },
      ]),
    ).toEqual({ left: 0, top: 20, width: 55, height: 50 });
  });
});

describe('fitScale', () => {
  it('is limited by the tighter dimension', () => {
    expect(fitScale({ width: 1024, height: 768 }, { width: 512, height: 1000 })).toBe(0.5);
    expect(fitScale({ width: 1024, height: 768 }, { width: 4000, height: 384 })).toBe(0.5);
  });

  it('scales up when there is room', () => {
    expect(fitScale({ width: 100, height: 50 }, { width: 300, height: 300 })).toBe(3);
  });

  it('is 0 when there is no room', () => {
    expect(fitScale({ width: 100, height: 50 }, { width: 0, height: 300 })).toBe(0);
  });
});

describe('backingSize', () => {
  it('multiplies by the pixel ratio and rounds to whole device pixels', () => {
    expect(backingSize({ width: 1024, height: 768 }, 2)).toEqual({ width: 2048, height: 1536 });
    expect(backingSize({ width: 1281, height: 721 }, 0.5)).toEqual({ width: 641, height: 361 });
  });

  it('keeps at least one pixel', () => {
    expect(backingSize({ width: 14, height: 67 }, 0)).toEqual({ width: 1, height: 1 });
  });
});
