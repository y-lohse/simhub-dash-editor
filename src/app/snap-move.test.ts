import { describe, expect, it } from 'vitest';
import type { MovePlan } from '../model/move-items';
import { IDENTITY, rotationAboutCentre, type Matrix, type Point } from '../renderer/geometry';
import { targetsOf } from './snap';
import { snapMove } from './snap-move';

const screen = { width: 800, height: 480 };
// One target item, from 300 to 400 across and 200 to 260 down.
const targets = targetsOf(screen, [{ left: 300, top: 200, width: 100, height: 60 }], []);
const box = { left: 40, top: 40, width: 120, height: 80 };

const plan = (fixed: Partial<MovePlan['fixed']> = {}, left = 40, top = 40): MovePlan => ({
  movers: [{ path: '0', left, top }],
  blocked: [],
  fixed: { left: false, top: false, ...fixed },
});

const move = (
  movement: Point,
  {
    matrix = IDENTITY,
    fixed = {},
    shift = false,
    reach = 6,
  }: { matrix?: Matrix; fixed?: Partial<MovePlan['fixed']>; shift?: boolean; reach?: number } = {},
) => snapMove({ box, targets }, plan(fixed), matrix, movement, shift, reach);

const shown = ({ lines }: ReturnType<typeof move>) =>
  lines.map(({ axis, at }) => `${axis} ${String(at)}`);

describe('snapMove', () => {
  it('snaps each axis on its own', () => {
    // The left edge at 297 is 3 from 300; nothing is near the top at 100.
    const one = move({ x: 257, y: 60 });
    expect(one.distance).toEqual({ left: 260, top: 60 });
    expect(shown(one)).toEqual(['x 300']);
    // The bottom at 196 is 4 from 200 too.
    const both = move({ x: 257, y: 76 });
    expect(both.distance).toEqual({ left: 260, top: 80 });
    expect(shown(both)).toEqual(['x 300', 'y 200']);
    expect(both.lines[1]).toEqual({ axis: 'y', at: 200, from: 300, to: 420 });
  });

  it('snaps the centre to the centre of the screen', () => {
    // Centre of the box at 100 + 303 = 403, of the screen at 400.
    const snapped = move({ x: 303, y: 300 });
    expect(snapped.distance.left).toBe(300);
    expect(shown(snapped)).toContain('x 400');
  });

  it('leaves the pointer alone without snapping or beyond reach', () => {
    for (const reach of [null, 2]) {
      const snapped = snapMove({ box, targets }, plan(), IDENTITY, { x: 257, y: 60 }, false, reach);
      expect(snapped).toEqual({ distance: { left: 257, top: 60 }, lines: [] });
    }
  });

  it('does not snap the axis Shift holds, nor shows its line', () => {
    // Level with the screen's top edge already, which is no snap along x alone.
    const snapped = snapMove(
      { box: { ...box, top: 0 }, targets },
      plan(),
      IDENTITY,
      { x: 257, y: 3 },
      true,
      6,
    );
    expect(snapped.distance).toEqual({ left: 260, top: 0 });
    expect(shown(snapped)).toEqual(['x 300']);
  });

  it('does not snap a blocked value', () => {
    const snapped = move({ x: 257, y: 77 }, { fixed: { left: true } });
    expect(snapped.distance).toEqual({ left: 0, top: 80 });
    expect(shown(snapped)).toEqual(['y 200']);
    expect(move({ x: 257, y: 77 }, { fixed: { left: true, top: true } }).lines).toEqual([]);
  });

  it('slides along the free axis of a quarter-turned group', () => {
    // Top runs towards the left of the screen: with Left blocked, only x can snap.
    const matrix = rotationAboutCentre(box, 90);
    const snapped = move({ x: 257, y: 77 }, { matrix, fixed: { left: true } });
    expect(snapped.distance.left).toBe(0);
    expect(snapped.distance.top).toBeCloseTo(-260);
    expect(shown(snapped)).toEqual(['x 300']);
  });

  it('slides along an oblique axis until the nearest line of either axis is met', () => {
    // Left points down and to the right at 30°; Top is blocked.
    const matrix = rotationAboutCentre(box, 30);
    const along = { x: Math.cos(Math.PI / 6), y: 0.5 };
    const movement = { x: along.x * 297, y: along.y * 297 };
    const snapped = move(movement, { matrix, fixed: { top: true } });
    expect(snapped.distance.top).toBe(0);
    // At 297 the middle is at 228.5 and the left edge at 297.2: 230 is 3 further along, 300 is
    // 3.2 further.
    expect(snapped.distance.left).toBeCloseTo(300);
    expect(shown(snapped)).toEqual(['y 230']);
  });

  it('slides to a guide rather than to an item as far away on the other axis', () => {
    const matrix = rotationAboutCentre(box, 45);
    const start = 40 + 100 * Math.SQRT1_2;
    const line = { from: 0, to: 10 };
    const both = {
      x: [{ ...line, axis: 'x', at: start + 2, guide: false }],
      y: [{ ...line, axis: 'y', at: start - 2, guide: true }],
    } as const;
    const movement = { x: 100 * Math.SQRT1_2, y: 100 * Math.SQRT1_2 };
    const snapped = snapMove(
      { box, targets: both },
      plan({ top: true }),
      matrix,
      movement,
      false,
      6,
    );
    expect(snapped.distance.left).toBeCloseTo(100 - 2 * Math.SQRT2);
  });

  it('matches on screen in a turned group with both values free', () => {
    const matrix = rotationAboutCentre(box, 90);
    const snapped = move({ x: 257, y: 77 }, { matrix });
    expect(snapped.distance.left).toBeCloseTo(80);
    expect(snapped.distance.top).toBeCloseTo(-260);
  });

  it('lands a fractional written position on a whole target', () => {
    // 40.5 is written as 41 + the distance once moved.
    const snapped = snapMove(
      { box: { ...box, left: 40.5 }, targets },
      plan({}, 40.5),
      IDENTITY,
      { x: 257, y: 0 },
      false,
      6,
    );
    expect(Math.round(40.5 + Math.round(snapped.distance.left))).toBe(300);
  });
});
