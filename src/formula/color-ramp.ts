import type { ArgbColor } from './color-text';
import { roundToEven } from './conversions';

interface ColorStop {
  readonly value: number;
  readonly color: ArgbColor;
}

function blend(value: number, start: ColorStop, end: ColorStop): ArgbColor {
  const span = end.value - start.value;
  // Halving both differences keeps even a span across ±Number.MAX_VALUE finite.
  const t = Number.isFinite(span)
    ? (value - start.value) / span
    : (value / 2 - start.value / 2) / (end.value / 2 - start.value / 2);
  const channel = (from: number, to: number) => roundToEven(from + (to - from) * t);
  return {
    a: channel(start.color.a, end.color.a),
    r: channel(start.color.r, end.color.r),
    g: channel(start.color.g, end.color.g),
    b: channel(start.color.b, end.color.b),
  };
}

/** Returns null for non-finite inputs or a middle stop outside the endpoints. */
export function sampleColorRamp(
  value: number,
  stops: readonly [ColorStop, ColorStop] | readonly [ColorStop, ColorStop, ColorStop],
): ArgbColor | null {
  const [start, second, third] = stops;
  const end = third ?? second;
  const middle = third ? second : undefined;
  if (!Number.isFinite(value) || stops.some((stop) => !Number.isFinite(stop.value))) return null;
  const before =
    start.value <= end.value ? (a: number, b: number) => a < b : (a: number, b: number) => a > b;
  if (middle && (before(middle.value, start.value) || before(end.value, middle.value))) return null;
  if (start.value === end.value || !before(start.value, value)) return start.color;
  if (!before(value, end.value)) return end.color;
  if (!middle) return blend(value, start, end);
  if (value === middle.value) return middle.color;
  return before(value, middle.value) ? blend(value, start, middle) : blend(value, middle, end);
}
