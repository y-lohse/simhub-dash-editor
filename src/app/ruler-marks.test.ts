import { describe, expect, it } from 'vitest';
import { crispLine, rulerMarks } from './ruler-marks';

const numbers = (...ruler: Parameters<typeof rulerMarks>) =>
  rulerMarks(...ruler)
    .filter(({ numbered }) => numbered)
    .map(({ at }) => at);

describe('rulerMarks', () => {
  it('numbers from the dashboard’s edge, on both sides of it', () => {
    // 200 px of ruler at 100 %, the edge 60 px in.
    expect(numbers(1, 60, 200)).toEqual([-50, 0, 50, 100]);
    expect(rulerMarks(1, 60, 200).map(({ at }) => at)).toContain(-5);
  });

  it('puts the numbers at least 50 px apart, and every mark on a whole pixel, at every zoom', () => {
    expect(numbers(0.1, 0, 128)).toEqual([0, 500, 1000]);
    expect(numbers(0.6, 0, 200)).toEqual([0, 100, 200, 300]);
    expect(numbers(16, 0, 200)).toEqual([0, 5, 10]);
    for (let scale = 0.05; scale <= 16; scale *= 1.07) {
      const marks = rulerMarks(scale, -123.4, 1200);
      const [first = NaN, second = NaN] = marks.map(({ at }) => at);
      expect((second - first) * scale).toBeGreaterThanOrEqual(4);
      expect(marks.every(({ at }) => Number.isInteger(at))).toBe(true);
      const [from = NaN, to = NaN] = numbers(scale, -123.4, 1200);
      expect((to - from) * scale).toBeGreaterThanOrEqual(50);
      expect((to - from) * scale).toBeLessThan(135);
    }
  });

  it('marks single pixels at a strong zoom', () => {
    expect(rulerMarks(16, -16 * 100, 48).map(({ at }) => at)).toEqual([100, 101, 102, 103]);
  });
});

describe('crispLine', () => {
  it('covers whole device pixels, around the position', () => {
    expect(crispLine(10.4, 1)).toEqual({ start: 10, width: 1 });
    // 20.8 device pixels: from 20 to 22.
    expect(crispLine(10.4, 2)).toEqual({ start: 10, width: 1 });
    const { start, width } = crispLine(10.4, 1.5);
    expect([start * 1.5, width * 1.5]).toEqual([15, 2]);
  });
});
