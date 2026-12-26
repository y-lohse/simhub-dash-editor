import { describe, expect, it } from 'vitest';
import { IDENTITY, multiply, rotationAboutCentre, translation } from '../renderer/geometry';
import { clickedBox, drawnBox } from './draw-box';
import { targetsOf } from './snap';

const targets = targetsOf({ width: 800, height: 480 }, [], []);
const free = { square: false, reach: null, targets };

describe('clickedBox', () => {
  it('centres the size on the point, in whole pixels', () => {
    expect(clickedBox({ width: 100, height: 70 }, { x: 200.4, y: 100.2 }, IDENTITY)).toEqual({
      left: 150,
      top: 65,
      width: 100,
      height: 70,
    });
  });

  it('is in the coordinates of the container', () => {
    const size = { width: 10, height: 10 };
    expect(clickedBox(size, { x: 105, y: 55 }, translation(100, 50))).toEqual({
      left: 0,
      top: 0,
      ...size,
    });
  });
});

describe('drawnBox', () => {
  it('takes a drag in any direction, in whole pixels', () => {
    const expected = { left: 10, top: 20, width: 90, height: 40 };
    const corners = [
      [10.2, 19.8],
      [99.6, 60.4],
    ] as const;
    const [[ax, ay], [bx, by]] = corners;
    for (const [from, to] of [
      [
        { x: ax, y: ay },
        { x: bx, y: by },
      ],
      [
        { x: bx, y: by },
        { x: ax, y: ay },
      ],
      [
        { x: ax, y: by },
        { x: bx, y: ay },
      ],
    ] as const) {
      expect(drawnBox(IDENTITY, from, to, free).box).toEqual(expected);
    }
  });

  it('is at least 1 pixel wide and high', () => {
    const { box } = drawnBox(IDENTITY, { x: 10, y: 10 }, { x: 50, y: 10 }, free);
    expect(box).toEqual({ left: 10, top: 10, width: 40, height: 1 });
  });

  it('makes a square of the larger side, towards where it was dragged', () => {
    const square = { ...free, square: true };
    expect(drawnBox(IDENTITY, { x: 100, y: 100 }, { x: 40, y: 120 }, square).box).toEqual({
      left: 40,
      top: 100,
      width: 60,
      height: 60,
    });
  });

  it('is drawn along the axes of a turned container', () => {
    // A quarter turn about (50, 50): the container's x axis points down the screen.
    const matrix = rotationAboutCentre({ left: 0, top: 0, width: 100, height: 100 }, 90);
    const { box } = drawnBox(matrix, { x: 90, y: 10 }, { x: 60, y: 30 }, free);
    expect(box).toEqual({ left: 10, top: 10, width: 20, height: 30 });
  });

  it('snaps both corners and shows the lines, in dashboard pixels', () => {
    const snapping = { ...free, reach: 6 };
    const { box, lines } = drawnBox(
      translation(100, 0),
      { x: 3, y: 100 },
      { x: 397, y: 200 },
      snapping,
    );
    // From the screen's left edge to its centre, in a container that starts at x = 100.
    expect(box).toEqual({ left: -100, top: 100, width: 400, height: 100 });
    expect(lines.map(({ axis, at }) => [axis, at])).toEqual([
      ['x', 0],
      ['x', 400],
    ]);
  });

  it('does not snap without a reach', () => {
    const { box, lines } = drawnBox(IDENTITY, { x: 3, y: 100 }, { x: 397, y: 200 }, free);
    expect([box.left, box.width, lines.length]).toEqual([3, 394, 0]);
  });

  it('does not snap in a container turned by other than quarter turns', () => {
    const matrix = multiply(
      translation(100, 100),
      rotationAboutCentre({ left: 0, top: 0, width: 10, height: 10 }, 30),
    );
    const options = { ...free, reach: 6 };
    const { lines } = drawnBox(matrix, { x: 1, y: 1 }, { x: 399, y: 239 }, options);
    expect(lines).toEqual([]);
  });
});
