import { describe, expect, it } from 'vitest';
import { turnedAxes, type Axes, type Turn } from '../model/geometry';
import { fittedTurn } from './fit-turn';

const expectAxes = (actual: Axes, expected: Axes) => {
  for (const key of ['a', 'b', 'c', 'd'] as const) expect(actual[key]).toBeCloseTo(expected[key]);
};

describe('fittedTurn', () => {
  it('finds a skew and rotation again, the ones the item had', () => {
    for (const rotation of [-170, -90, 0, 25, 90, 180]) {
      for (const skewX of [-60, 0, 20, 45]) {
        for (const skewY of [-35, 0, 10, 50]) {
          const turn: Turn = { skewX, skewY, rotation };
          const fitted = fittedTurn(turnedAxes(turn), rotation);
          expect(fitted.exact).toBe(true);
          expect(fitted.turn.rotation).toBeCloseTo(rotation);
          expect(fitted.turn.skewX).toBeCloseTo(skewX);
          expect(fitted.turn.skewY).toBeCloseTo(skewY);
        }
      }
    }
  });

  it('keeps the directions of a stretched shape, and says that it is another one', () => {
    // A square turned by 45° in a group slanted by 45°.
    const half = Math.SQRT1_2;
    const { turn, exact } = fittedTurn({ a: 2 * half, b: half, c: 0, d: half }, 45);
    expect(exact).toBe(false);
    const { a, b, c, d } = turnedAxes(turn);
    expect(b / a).toBeCloseTo(0.5);
    expect(c / d).toBeCloseTo(0);
    expectAxes(turnedAxes(fittedTurn({ a, b, c, d }, turn.rotation).turn), { a, b, c, d });
  });
});
