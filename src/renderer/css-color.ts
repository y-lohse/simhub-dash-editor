import { parseColor } from '../model/color';

/** A canvas colour for SimHub's `#AARRGGBB`; null when the text is not one. */
export function cssColor(text: string): string | null {
  const color = parseColor(text);
  if (color === null) return null;
  return `rgba(${String(color.r)}, ${String(color.g)}, ${String(color.b)}, ${String(color.a / 255)})`;
}
