// What a colour scale's strip shows: the canvas's own colours, from the same function.
import { double } from '../formula/values';
import { sampleGradient } from '../live/convert-result';
import type { ColorGradientBindingProps } from '../model/dashboard';

const SAMPLES = 200;

export interface ScaleStrip {
  /** The numbers at its two ends, a little beyond the scale's own values. */
  readonly from: number;
  readonly to: number;
  /** `#AARRGGBB`, evenly spaced from `from` to `to`. */
  readonly colours: readonly string[];
}

/** The colour the canvas gives `number`; null when the scale gives none. */
export function scaleColour(binding: ColorGradientBindingProps, number: number): string | null {
  const sampled = sampleGradient(double(number), binding);
  return 'value' in sampled && typeof sampled.value === 'string' ? sampled.value : null;
}

/** Null when the scale gives no colour at all. */
export function scaleStrip(binding: ColorGradientBindingProps): ScaleStrip | null {
  const values = [
    binding.StartColorValue,
    binding.EndColorValue,
    ...(binding.EnableMiddleColor === true ? [binding.MiddleColorValue] : []),
  ].filter((value) => value !== undefined);
  if (values.length === 0) return null;
  const low = Math.min(...values);
  const high = Math.max(...values);
  // The end colours show beyond the values.
  const margin = high / 10 - low / 10 || 1;
  const from = low - margin;
  const to = high + margin;
  const colours: string[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const share = (i + 0.5) / SAMPLES;
    const colour = scaleColour(binding, from * (1 - share) + to * share);
    if (colour === null) return null;
    colours.push(colour);
  }
  return { from, to, colours };
}

/** Where `number` is along the strip, from 0 to 1; a number beyond an end is at that end. */
export function stripPlace({ from, to }: ScaleStrip, number: number): number {
  return Math.min(1, Math.max(0, (number - from) / (to - from)));
}
