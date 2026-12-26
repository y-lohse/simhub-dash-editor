import { describe, expect, it } from 'vitest';
import type { Item } from '../model/dashboard';
import { UPRIGHT } from '../model/geometry';
import { planResize, resize, type DrawnItem, type Handle } from '../model/resize-items';
import { IDENTITY, rotationAboutCentre, type Matrix, type Point } from '../renderer/geometry';
import { newGuide } from './guides';
import { targetsOf, type SnapTargets } from './snap';
import { snapResize } from './snap-resize';

const screen = { width: 800, height: 480 };

const rectangle = (Left: number, Top: number, Width: number, Height: number): Item => ({
  kind: 'RectangleItem',
  props: {
    $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.RectangleItem, SimHub.Plugins',
    Left,
    Top,
    Width,
    Height,
  },
});

function planOf(boxes: readonly (readonly [number, number, number, number, number?])[]) {
  const items = boxes.map(([left, top, width, height]) => rectangle(left, top, width, height));
  const drawn = boxes.map(([left, top, width, height, rotation = 0]): DrawnItem => ({
    box: { left, top, width, height },
    turn: { ...UPRIGHT, rotation },
    imageKnown: true,
  }));
  const paths = items.map((_, i) => String(i));
  const plan = planResize(items, paths, (path) => drawn[Number(path)], true);
  if (plan === null) throw new Error('No plan');
  return plan;
}

// A target from 300 to 400 across and 200 to 260 down.
const targets = targetsOf(screen, [{ left: 300, top: 200, width: 100, height: 60 }], []);

function snapped(
  plan: ReturnType<typeof planOf>,
  handle: Handle,
  pointer: Point,
  {
    keepRatio = false,
    fromCentre = false,
    container = IDENTITY,
    reach = 6,
    to = targets,
  }: {
    keepRatio?: boolean;
    fromCentre?: boolean;
    container?: Matrix;
    reach?: number;
    to?: SnapTargets;
  } = {},
) {
  const modifiers = { keepRatio, fromCentre };
  const found = snapResize({ targets: to, container }, plan, handle, pointer, modifiers, reach);
  return {
    boxes: resize(plan, handle, found.delta, modifiers).items.map(({ box }) => [
      box.left,
      box.top,
      box.width,
      box.height,
    ]),
    lines: found.lines.map(({ axis, at }) => `${axis} ${String(at)}`),
  };
}

// From 100 to 220 across and 100 to 180 down.
const box = planOf([[100, 100, 120, 80]]);
const east: Handle = { x: 1, y: 0 };
const south: Handle = { x: 0, y: 1 };
const corner: Handle = { x: 1, y: 1 };
const northWest: Handle = { x: -1, y: -1 };

describe('snapResize', () => {
  it('snaps the dragged side only', () => {
    // The right side at 297; the top, level with nothing, and the left stay.
    expect(snapped(box, east, { x: 77, y: 50 })).toEqual({
      boxes: [[100, 100, 200, 80]],
      lines: ['x 300'],
    });
    expect(snapped(box, south, { x: 50, y: 22 })).toEqual({
      boxes: [[100, 100, 120, 100]],
      lines: ['y 200'],
    });
  });

  it('snaps both sides of a corner, each on its own', () => {
    expect(snapped(box, corner, { x: 77, y: 22 })).toEqual({
      boxes: [[100, 100, 200, 100]],
      lines: ['x 300', 'y 200'],
    });
    // The left and top sides to the screen's edges.
    expect(snapped(box, northWest, { x: -97, y: -104 })).toEqual({
      boxes: [[0, 0, 220, 180]],
      lines: ['x 0', 'y 0'],
    });
  });

  it('reaches further at a lower zoom', () => {
    expect(snapped(box, east, { x: 57, y: 0 }, { reach: 6 }).lines).toEqual([]);
    expect(snapped(box, east, { x: 57, y: 0 }, { reach: 24 }).boxes).toEqual([[100, 100, 200, 80]]);
    expect(snapped(box, east, { x: 78, y: 0 }, { reach: 1.5 }).lines).toEqual([]);
  });

  it('keeps the proportions, by the nearer side', () => {
    // Shift on the corner: 3:2. The right side is 3 from 300, the bottom far from any line.
    const lower = targetsOf(screen, [{ left: 300, top: 400, width: 100, height: 60 }], []);
    expect(snapped(box, corner, { x: 77, y: 0 }, { keepRatio: true, to: lower })).toEqual({
      boxes: [[100, 100, 200, 133]],
      lines: ['x 300'],
    });
    // With a line 1 from the bottom too, that one is nearer.
    expect(snapped(box, corner, { x: 77, y: 0 }, { keepRatio: true }).lines).toEqual(['y 230']);
    // The bottom at 197 is 3 from 200; the width follows it.
    expect(snapped(box, corner, { x: 0, y: 17 }, { keepRatio: true })).toEqual({
      boxes: [[100, 100, 150, 100]],
      lines: ['y 200'],
    });
  });

  it('keeps the proportions by a guide rather than by an item as far away', () => {
    // The corner at (248, 248) is 2 short of the item at 250 and 2 past the guide at 246.
    const square = planOf([[100, 100, 100, 100]]);
    const item = { left: 250, top: 400, width: 100, height: 60 };
    const guided = targetsOf(screen, [item], [newGuide('y', 246)]);
    const options = { keepRatio: true, to: guided };
    expect(snapped(square, corner, { x: 48, y: 48 }, options)).toEqual({
      boxes: [[100, 100, 146, 146]],
      lines: ['y 246'],
    });
  });

  it('does not snap a proportional resize that would throw the other side', () => {
    // 400 × 20: 4 px more height would be 80 px more width.
    const wide = planOf([[100, 176, 400, 20]]);
    const found = snapped(wide, corner, { x: 0, y: 0 }, { keepRatio: true });
    expect(found).toEqual({ boxes: [[100, 176, 400, 20]], lines: [] });
  });

  it('snaps the dragged side from the centre', () => {
    // Alt: the right side at 297, the left one goes as far the other way.
    expect(snapped(box, east, { x: 77, y: 0 }, { fromCentre: true })).toEqual({
      boxes: [[20, 100, 280, 80]],
      lines: ['x 300'],
    });
  });

  it('snaps a quarter-turned item by what is its side on screen', () => {
    // Turned by 90° about (160, 140), its width runs down the screen: the bottom is at 200.
    const turned = planOf([[100, 100, 120, 80, 90]]);
    const found = snapped(turned, east, { x: 56, y: 0 }, { container: IDENTITY });
    expect(found.lines).toEqual(['y 260']);
    expect(found.boxes[0]?.slice(2)).toEqual([180, 80]);
  });

  it('snaps in a turned group by what is its side on screen', () => {
    // The group turns by 180° about (400, 240): the item's right side is its left one on screen,
    // at 800 - 220 = 580. Dragged to 403, it is 3 from the screen's centre and the target's edge.
    const container = rotationAboutCentre({ left: 0, top: 0, ...screen }, 180);
    expect(snapped(box, east, { x: 177, y: 0 }, { container })).toEqual({
      boxes: [[100, 100, 300, 80]],
      lines: ['x 400'],
    });
  });

  it('does not snap a frame turned by another angle', () => {
    const turned = planOf([[100, 100, 120, 80, 30]]);
    expect(snapped(turned, east, { x: 77, y: 0 }, { reach: 50 }).lines).toEqual([]);
  });

  it('snaps the side of the frame of several items', () => {
    const two = planOf([
      [100, 100, 40, 40],
      [180, 100, 40, 40],
    ]);
    expect(snapped(two, east, { x: 77, y: 0 })).toEqual({
      boxes: [
        [100, 100, 67, 40],
        [233, 100, 67, 40],
      ],
      lines: ['x 300'],
    });
  });

  it('reaches the target with a turned item among several, or does not snap', () => {
    const mixed = planOf([
      [100, 100, 40, 40],
      [180, 100, 60, 20, 30],
    ]);
    for (let x = 60; x <= 100; x++) {
      const found = snapResize(
        { targets, container: IDENTITY },
        mixed,
        east,
        { x, y: 0 },
        { keepRatio: false, fromCentre: false },
        6,
      );
      if (found.lines.length === 0) {
        expect(found.delta).toEqual({ x, y: 0 });
        continue;
      }
      const right = resize(mixed, east, found.delta, { keepRatio: false, fromCentre: false });
      const edges = right.items.map(({ box }, i) => {
        const turn = ((mixed.targets[i]?.turn.rotation ?? 0) * Math.PI) / 180;
        const half = Math.abs(box.width * Math.cos(turn)) + Math.abs(box.height * Math.sin(turn));
        return box.left + box.width / 2 + half / 2;
      });
      expect(Math.abs(Math.max(...edges) - (found.lines[0]?.at ?? 0))).toBeLessThanOrEqual(0.51);
    }
  });
});
