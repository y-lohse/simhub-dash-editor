import { namedColors } from './named-colors';

export interface ArgbColor {
  readonly a: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

const hexColor = /^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i;
const scNumber = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

function trimColor(text: string): string {
  return text.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '');
}

function unpackArgb(value: number): ArgbColor {
  return { a: value >>> 24, r: (value >>> 16) & 255, g: (value >>> 8) & 255, b: value & 255 };
}

function parseScNumber(token: string): number | undefined {
  if (token === 'NaN') return NaN;
  if (token === 'Infinity' || token === '-Infinity') return Number(token);
  if (!scNumber.test(token)) return undefined;
  const value = Math.fround(Number(token));
  return Number.isFinite(value) ? value : undefined;
}

function unit(value: number): number {
  return value > 0 ? Math.min(value, 1) : 0;
}

function scByte(value: number, gamma: boolean): number {
  const x = unit(value);
  const f = Math.fround;
  if (!gamma) return Math.trunc(f(f(x * 255) + 0.5));
  if (x <= 0.0031308) return Math.trunc(f(f(f(255 * x) * f(12.92)) + 0.5));
  const srgb = f(f(f(1.055) * f(x ** (1 / 2.4))) - f(0.055));
  return Math.trunc(f(f(255 * srgb) + 0.5));
}

function readScRgb(text: string): ArgbColor | null {
  const tokens = text.split(',').flatMap((part) => trimColor(part).split(/\p{White_Space}+/u));
  if (tokens.length !== 3 && tokens.length !== 4) return null;
  if (tokens.length === 3) tokens.unshift('1');
  const [a, r, g, b] = tokens.map(parseScNumber);
  if (a === undefined || r === undefined || g === undefined || b === undefined) return null;
  return { a: scByte(a, false), r: scByte(r, true), g: scByte(g, true), b: scByte(b, true) };
}

/** Returns null for invalid or profile-backed colour text. */
export function readColorText(text: string): ArgbColor | null {
  const trimmed = trimColor(text);
  if (trimmed.startsWith('sc#')) return readScRgb(trimmed.slice(3));
  if (hexColor.test(trimmed)) {
    let digits = trimmed.slice(1);
    if (digits.length <= 4) digits = digits.replace(/./g, '$&$&');
    if (digits.length === 6) digits = `FF${digits}`;
    return unpackArgb(Number.parseInt(digits, 16));
  }
  if (!/^[a-z]+$/i.test(trimmed)) return null;
  const named = namedColors.get(trimmed.toLowerCase());
  return named === undefined ? null : unpackArgb(named);
}
