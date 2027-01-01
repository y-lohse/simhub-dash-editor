import { describe, expect, it } from 'vitest';
import {
  fittedPlacement,
  MAX_SCALE,
  MIN_SCALE,
  panBy,
  partInArea,
  placementOf,
  viewOfScreen,
  visiblePart,
  wheelPixels,
  wheelZoomFactor,
  wholeArea,
  zoomAt,
  zoomedOf,
} from './canvas-view';
import { dashboardToPointer, pointerToDashboard } from './dashboard-point';

const base = { width: 800, height: 400 };
const area = { width: 1000, height: 600 };

describe('pointerToDashboard and dashboardToPointer', () => {
  it.each([
    [
      { scale: 0.1, left: 0, top: 0 },
      { x: 40, y: 20 },
      { x: 400, y: 200 },
    ],
    [
      { scale: 1, left: 100, top: 50 },
      { x: 150, y: 60 },
      { x: 50, y: 10 },
    ],
    [
      { scale: 2.5, left: -300, top: 25 },
      { x: 200, y: 0 },
      { x: 200, y: -10 },
    ],
    [
      { scale: 16, left: -5000, top: -2400 },
      { x: 8, y: 16 },
      { x: 313, y: 151 },
    ],
  ])('converts both ways at %o', (placement, pointer, point) => {
    expect(pointerToDashboard(pointer, placement)).toEqual(point);
    expect(dashboardToPointer(point, placement)).toEqual(pointer);
  });
});

describe('zoomAt', () => {
  const placements = [
    fittedPlacement(base, area),
    { scale: 0.11, left: 450, top: 270 },
    { scale: 3, left: -700.5, top: -333.25 },
    { scale: 15.5, left: -9000, top: -4000 },
  ];
  it.each(placements)('keeps the dashboard point under the pointer from %o', (from) => {
    const pointer = { x: 480, y: 310 };
    const point = pointerToDashboard(pointer, from);
    for (const scale of [0.001, 0.1, 0.73, 1, 4, 16, 1000]) {
      const to = zoomAt(from, base, area, pointer, scale);
      expect(to.scale).toBe(Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale)));
      const shown = dashboardToPointer(point, to);
      expect(shown.x).toBeCloseTo(pointer.x, 6);
      expect(shown.y).toBeCloseTo(pointer.y, 6);
    }
  });

  it('keeps the point at the edge of the area, where little of the dashboard stays', () => {
    const from = { scale: 1, left: -760, top: 100 };
    const pointer = { x: 4, y: 200 };
    const to = zoomAt(from, base, area, pointer, 0.5);
    expect(dashboardToPointer(pointerToDashboard(pointer, from), to)).toEqual(pointer);
  });

  it('leaves a fitted scale beyond a limit, but goes no further from it', () => {
    const pointer = { x: 500, y: 300 };
    const huge = { scale: 40, left: 0, top: 0 };
    expect(zoomAt(huge, base, area, pointer, 60).scale).toBe(40);
    expect(zoomAt(huge, base, area, pointer, 20).scale).toBe(20);
    const tiny = { scale: 0.05, left: 0, top: 0 };
    expect(zoomAt(tiny, base, area, pointer, 0.01).scale).toBe(0.05);
    expect(zoomAt(tiny, base, area, pointer, 0.07).scale).toBe(0.07);
  });
});

describe('panBy', () => {
  it('moves the view', () => {
    expect(panBy({ scale: 1, left: 100, top: 100 }, base, area, -30, 12)).toEqual({
      scale: 1,
      left: 70,
      top: 112,
    });
  });

  it('keeps some of the dashboard in view on every side', () => {
    const from = { scale: 2, left: 0, top: 0 };
    expect(panBy(from, base, area, -1e6, -1e6)).toEqual({ scale: 2, left: -1568, top: -768 });
    expect(panBy(from, base, area, 1e6, 1e6)).toEqual({ scale: 2, left: 968, top: 568 });
  });
});

describe('placementOf', () => {
  it('centres a fitted dashboard with a margin, in any area', () => {
    expect(placementOf(null, base, area)).toEqual({ scale: 1.21, left: 16, top: 58 });
    expect(placementOf(null, base, { width: 432, height: 600 })).toEqual({
      scale: 0.5,
      left: 16,
      top: 200,
    });
  });

  it('keeps the zoom and the centre point of a zoomed view in another area', () => {
    const zoomed = zoomedOf({ scale: 4, left: -1000, top: -500 }, area);
    expect(placementOf(zoomed, base, area)).toEqual({ scale: 4, left: -1000, top: -500 });
    expect(placementOf(zoomed, base, { width: 600, height: 400 })).toEqual({
      scale: 4,
      left: -1200,
      top: -600,
    });
  });

  it('brings a dashboard that a smaller area would lose back into view', () => {
    const zoomed = zoomedOf({ scale: 1, left: 990, top: 100 }, area);
    const small = { width: 300, height: 600 };
    expect(placementOf(zoomed, base, small).left).toBe(299);
  });
});

describe('viewOfScreen', () => {
  it('fits another screen, and brings back the view of one it is to come back to', () => {
    const race = { scale: 2, centre: { x: 10, y: 20 } };
    const outer = { scale: 3, centre: { x: 1, y: 2 } };
    const start = { key: 'race', zoomed: race, kept: new Map() };
    const inOuter = viewOfScreen(start, 'outer', ['race']);
    expect(inOuter.zoomed).toBeNull();
    const inInner = viewOfScreen({ ...inOuter, zoomed: outer }, 'inner', ['race', 'outer']);
    expect(inInner.zoomed).toBeNull();
    expect(viewOfScreen(inInner, 'outer', ['race']).zoomed).toEqual(outer);
    expect(viewOfScreen(inInner, 'race', []).zoomed).toEqual(race);
    const left = viewOfScreen(inInner, 'pits', []);
    expect(viewOfScreen(left, 'race', []).zoomed).toBeNull();
  });
});

describe('visiblePart', () => {
  it.each([1, 1.25, 2])('is the whole fitted screen at device pixel ratio %s', (dpr) => {
    const part = visiblePart(fittedPlacement(base, area), base, area, dpr);
    expect(part.drawing).toEqual({
      left: 0,
      top: 0,
      width: Math.round(968 * dpr),
      height: Math.round(484 * dpr),
    });
    expect(part.css.left).toBeCloseTo(16, 0);
    expect(part.pixelRatio).toBeCloseTo(1.21 * dpr);
  });

  it.each([1, 1.5, 2])('never exceeds the area at 1600%% and device pixel ratio %s', (dpr) => {
    const placement = { scale: 16, left: -5000.3, top: -2000.7 };
    const { drawing, css } = visiblePart(placement, base, area, dpr);
    expect(drawing).toEqual({
      left: -Math.round(-5000.3 * dpr),
      top: -Math.round(-2000.7 * dpr),
      width: 1000 * dpr,
      height: 600 * dpr,
    });
    expect(css).toEqual({ left: 0, top: 0, width: 1000, height: 600 });
  });

  it('ends at the screen edges inside the area', () => {
    const part = visiblePart({ scale: 1, left: -700, top: 500 }, base, area, 2);
    expect(part.drawing).toEqual({ left: 1400, top: 0, width: 200, height: 200 });
    expect(part.css).toEqual({ left: 0, top: 500, width: 100, height: 100 });
  });
});

describe('wholeArea', () => {
  it('starts left of and above a fitted screen', () => {
    // 1.21 × at 16, 58: 32 and 116 device pixels.
    const whole = { left: -32, top: -116, width: 2000, height: 1200 };
    expect(wholeArea(fittedPlacement(base, area), area, 2)).toEqual(whole);
  });

  it('starts inside a screen that is zoomed in, as the part with the screen does', () => {
    const placement = { scale: 16, left: -5000.3, top: -2000.7 };
    const whole = wholeArea(placement, area, 1.5);
    expect(whole).toEqual({ left: 7500, top: 3001, width: 1500, height: 900 });
    expect(whole).toEqual(visiblePart(placement, base, area, 1.5).drawing);
  });

  it('goes on past the edges of a screen moved partly out of view', () => {
    const whole = wholeArea({ scale: 1, left: -700, top: 500 }, area, 2);
    expect(whole).toEqual({ left: 1400, top: -1000, width: 2000, height: 1200 });
  });

  it('covers a last device pixel that the area ends in', () => {
    const whole = wholeArea({ scale: 1, left: 0, top: 0 }, { width: 101, height: 50 }, 1.5);
    expect(whole).toEqual({ left: 0, top: 0, width: 152, height: 75 });
  });
});

describe('partInArea', () => {
  it('lies where the screen does, and past its edges', () => {
    const placement = { scale: 1, left: 20.3, top: -700.2 };
    const whole = wholeArea(placement, area, 2);
    const { drawing, css } = visiblePart(placement, base, area, 2);
    expect(partInArea(drawing, whole, 2)).toEqual(css);
    // 41 device pixels to the screen, less 21.
    expect(partInArea({ left: -21, top: 1400, width: 30, height: 10 }, whole, 2)).toEqual({
      left: 10,
      top: 0,
      width: 15,
      height: 5,
    });
  });
});

describe('wheel', () => {
  it('counts lines and pages in pixels', () => {
    const wheel = (deltaMode: number) => wheelPixels({ deltaX: 1, deltaY: -2, deltaMode }, area);
    expect(wheel(0)).toEqual({ x: 1, y: -2 });
    expect(wheel(1)).toEqual({ x: 16, y: -32 });
    expect(wheel(2)).toEqual({ x: 1000, y: -1200 });
  });

  it('zooms in scrolling up, by a limited step', () => {
    expect(wheelZoomFactor(-2)).toBeCloseTo(Math.exp(0.02));
    expect(wheelZoomFactor(100)).toBeCloseTo(Math.exp(-0.25));
  });
});
