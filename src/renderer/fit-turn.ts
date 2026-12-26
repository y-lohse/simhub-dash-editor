// The skew and rotation that give an item a shape: docs/decisions/0037-blur-and-skew.md.
import type { Axes, Turn } from '../model/geometry';

export interface FittedTurn {
  readonly turn: Turn;
  /** False when no skew and rotation give these axes without another width or height. */
  readonly exact: boolean;
}

const SAME = 1e-6;

/**
 * The skew and rotation whose axes are `axes`, or have at least their directions, with the lengths
 * as close as they get. Of several, the one with its rotation closest to `near`, in degrees.
 */
export function fittedTurn({ a, b, c, d }: Axes, near: number): FittedTurn {
  // Turned back by the rotation, the first axis is 1 long across, the second 1 long down.
  const solutions = (across: number, down: number): number[] => {
    const middle = Math.atan2(down, across);
    const apart = Math.acos(Math.min(1, 1 / Math.hypot(across, down)));
    return [middle - apart, middle + apart];
  };
  const candidates = [...solutions(a, b), ...solutions(d, -c), Math.atan2(b - c, a + d)].map(
    (angle) => {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const across = a * cos + b * sin;
      const down = d * cos - c * sin;
      return {
        rotation: degrees(angle),
        skewX: degrees(Math.atan((c * cos + d * sin) / down)),
        skewY: degrees(Math.atan((b * cos - a * sin) / across)),
        off: Math.abs(across - 1) + Math.abs(down - 1),
        turned: Math.abs(halfTurns(degrees(angle) - near)),
      };
    },
  );
  const { off, skewX, skewY, rotation } = candidates.reduce((best, each) => {
    const closer = each.off - best.off;
    return closer < -SAME || (closer < SAME && each.turned < best.turned - SAME) ? each : best;
  });
  return { turn: { skewX, skewY, rotation: halfTurns(rotation) }, exact: off < SAME };
}

/** The same angle, above -180 and up to 180. */
export function halfTurns(angle: number): number {
  const turned = angle % 360;
  if (turned > 180) return turned - 360;
  return turned <= -180 ? turned + 360 : turned;
}

export function degrees(radians: number): number {
  return (radians * 180) / Math.PI;
}
