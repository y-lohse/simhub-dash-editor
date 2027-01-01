/** Channels are integers from 0 to 255. */
export interface Color {
  a: number;
  r: number;
  g: number;
  b: number;
}

const AARRGGBB = /^#[0-9a-fA-F]{8}$/;

/** Reads SimHub's `#AARRGGBB` (alpha first, either case); null for anything else. */
export function parseColor(text: string): Color | null {
  if (!AARRGGBB.test(text)) return null;
  const channel = (start: number): number => Number.parseInt(text.slice(start, start + 2), 16);
  return { a: channel(1), r: channel(3), g: channel(5), b: channel(7) };
}

/**
 * Reads a colour as a user types it: also without `#`, and with six digits for an opaque one. What
 * a file has is read by `parseColor`.
 */
export function parseTypedColor(typed: string): Color | null {
  const digits = typed.trim().replace(/^#/, '');
  return parseColor(`#${digits.length === 6 ? 'FF' : ''}${digits}`);
}

/** Writes `#AARRGGBB` in upper case, the form SimHub writes. */
export function formatColor(color: Color): string {
  const channels = [color.a, color.r, color.g, color.b];
  for (const value of channels) {
    if (!Number.isInteger(value) || value < 0 || value > 255) {
      throw new RangeError(`Colour channel ${String(value)} is not an integer from 0 to 255`);
    }
  }
  return `#${channels.map((value) => value.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}
