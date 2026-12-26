/** A rectangle in dashboard base pixels, as SimHub's `Left`/`Top`/`Width`/`Height`. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

/** Per-side lengths, as `BorderLeft`/`BorderTop`/`BorderRight`/`BorderBottom` or `Padding*`. */
export interface Sides {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** An item's `SkewAngleX`, `SkewAngleY` and `Rotation`, in degrees. */
export interface Turn {
  readonly skewX: number;
  readonly skewY: number;
  readonly rotation: number;
}

export const UPRIGHT: Turn = { skewX: 0, skewY: 0, rotation: 0 };

/** Where an item's own directions go: one pixel across to `a`, `b`, one pixel down to `c`, `d`. */
export interface Axes {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
}

/** The slope of a skew close to 90°, whose tangent goes to infinity. */
const STEEPEST = 1000;
/** The least part of its area an item keeps: with none, a pointer's movement has no way back. */
const FLATTEST = 0.001;

/** docs/format/simhub-item-model.md, "Effects": one skew by both angles, then the rotation. */
export function turnedAxes({ skewX, skewY, rotation }: Turn): Axes {
  const across = slope(skewX);
  let down = slope(skewY);
  if (Math.abs(1 - across * down) < FLATTEST) down = (1 - FLATTEST) / across;
  const radians = (rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return {
    a: cos - sin * down,
    b: sin + cos * down,
    c: cos * across - sin,
    d: sin * across + cos,
  };
}

function slope(degrees: number): number {
  return Math.max(-STEEPEST, Math.min(STEEPEST, Math.tan((degrees * Math.PI) / 180)));
}
