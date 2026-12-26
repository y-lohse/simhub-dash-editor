import { describe, expect, it } from 'vitest';
import { newGuide } from './guides';
import { linesOf, matches, nearest, snapReach, targetsOf } from './snap';

const screen = { width: 800, height: 480 };
const noKeys = { metaKey: false, ctrlKey: false };

describe('snapping', () => {
  const boxes = [
    { left: 100, top: 40, width: 50, height: 20 },
    { left: 158, top: 300, width: 10, height: 30 },
  ];
  const targets = targetsOf(screen, boxes, []);

  it('has the edges and centres of the screen and of each box', () => {
    expect(targets.x.map(({ at }) => at)).toEqual([0, 400, 800, 100, 125, 150, 158, 163, 168]);
    expect(targets.y.map(({ at }) => at)).toEqual([0, 240, 480, 40, 50, 60, 300, 315, 330]);
  });

  it('takes the nearest target of any moving line, within reach', () => {
    // A box from 152 to 172: its left is 2 from 150, its centre (162) 1 from 163.
    const moving = linesOf({ left: 152, top: 0, width: 20, height: 1 }, 'x');
    expect(moving).toEqual([152, 162, 172]);
    expect(nearest(targets.x, moving, 6)).toBe(1);
    expect(nearest(targets.x, [175], 6)).toBeNull();
    expect(nearest(targets.x, [174], 6)).toBe(-6);
  });

  it('prefers the target further left or up at the same distance, whatever their order', () => {
    // 154 is 4 from both 150 and 158.
    expect(nearest(targets.x, [154], 6)).toBe(-4);
    expect(nearest(targets.x.toReversed(), [154], 6)).toBe(-4);
    // Two moving lines 2 from the same target: the way left.
    expect(nearest(targets.x, [152, 148], 6)).toBe(-2);
    expect(nearest(targets.x, [148, 152], 6)).toBe(-2);
  });

  it('has the guides, each on its own axis', () => {
    const guided = targetsOf(screen, [], [newGuide('x', 154), newGuide('y', 7)]);
    expect(guided.x.map(({ at }) => at)).toEqual([0, 400, 800, 154]);
    expect(guided.y.map(({ at }) => at)).toEqual([0, 240, 480, 7]);
  });

  it('prefers a guide at the same distance, not a guide further away', () => {
    // 154 is 4 from the item's edges at 150 and 158, and from the guide at 158.
    const same = targetsOf(screen, boxes, [newGuide('x', 158)]);
    expect(nearest(same.x, [154], 6)).toBe(4);
    expect(nearest(same.x.toReversed(), [154], 6)).toBe(4);
    const further = targetsOf(screen, boxes, [newGuide('x', 159)]);
    expect(nearest(further.x, [154], 6)).toBe(-4);
  });

  it('shows the line on a guide along the box only, as the guide itself is long', () => {
    const guided = targetsOf(screen, [], [newGuide('x', 154)]);
    const box = { left: 154, top: 100, width: 50, height: 10 };
    expect(matches(guided.x, [154], box)).toEqual([{ axis: 'x', at: 154, from: 100, to: 110 }]);
  });

  it('reaches the same number of screen pixels at every zoom', () => {
    expect([0.25, 1, 4].map((scale) => snapReach(true, noKeys, scale))).toEqual([24, 6, 1.5]);
    for (const scale of [0.25, 1, 4]) {
      const reach = 6 / scale;
      expect(nearest(targets.y, [480 + reach], reach)).toBeCloseTo(-reach);
      expect(nearest(targets.y, [480 + reach + 0.01], reach)).toBeNull();
    }
  });

  it('does not snap when switched off or with Cmd or Ctrl held', () => {
    expect(snapReach(false, noKeys, 1)).toBeNull();
    expect(snapReach(true, { metaKey: true, ctrlKey: false }, 1)).toBeNull();
    expect(snapReach(true, { metaKey: false, ctrlKey: true }, 1)).toBeNull();
  });

  it('spans each line over the box and every target on it', () => {
    const box = { left: 100, top: 100, width: 50, height: 10 };
    expect(matches(targets.x, linesOf(box, 'x'), box)).toEqual([
      { axis: 'x', at: 100, from: 40, to: 110 },
      { axis: 'x', at: 125, from: 40, to: 110 },
      { axis: 'x', at: 150, from: 40, to: 110 },
    ]);
    expect(matches(targets.x, [101], box)).toEqual([]);
  });
});
