// What a font file says of itself, for the lists of fonts.
import { parse, type FontTables } from 'opentype.js';
import { deriveWwsFamily, familyOf } from './font-family';

export interface FaceDescriptors {
  /** A single weight, or `min max` for a variable font with a `wght` axis. */
  weight: string;
  style: 'normal' | 'italic' | 'oblique';
}

export type WeightRange = readonly [min: number, max: number];

// OS/2 fsSelection bits.
const ITALIC = 1 << 0;
const OBLIQUE = 1 << 9;

export function descriptorsOf(tables: FontTables): FaceDescriptors {
  const wght = tables.fvar?.axes.find((axis) => axis.tag === 'wght');
  const weight =
    wght === undefined
      ? String(tables.os2?.usWeightClass ?? 400)
      : `${String(wght.minValue)} ${String(wght.maxValue)}`;
  const fsSelection = tables.os2?.fsSelection ?? 0;
  const style =
    (fsSelection & ITALIC) !== 0 ? 'italic' : (fsSelection & OBLIQUE) !== 0 ? 'oblique' : 'normal';
  return { weight, style };
}

export function weightRange({ weight }: FaceDescriptors): WeightRange {
  const [min = 400, max = min] = weight.split(' ').map(Number);
  return [min, max];
}

export interface FontInfo {
  readonly family: string;
  /** The family SimHub puts the font in: `family`, or that without words such as "Condensed". */
  readonly simhubFamily: string;
  readonly weights: WeightRange;
  readonly italic: boolean;
}

// By the bytes, which every version of the dashboard shares.
const known = new WeakMap<Uint8Array, { readonly info: FontInfo | null }>();

/** Null when the bytes are not a TrueType font that can be read. */
export function fontInfo(bytes: Uint8Array): FontInfo | null {
  const found = known.get(bytes);
  if (found !== undefined) return found.info;
  const info = readInfo(bytes);
  known.set(bytes, { info });
  return info;
}

function readInfo(bytes: Uint8Array): FontInfo | null {
  try {
    // A copy, so the buffer holds exactly these bytes (a view's `.buffer` can be larger).
    const { names, tables } = parse(new Uint8Array(bytes).buffer);
    const family = familyOf(names);
    if (family === null) return null;
    const descriptors = descriptorsOf(tables);
    return {
      family,
      simhubFamily: deriveWwsFamily(names)?.family ?? family,
      weights: weightRange(descriptors),
      italic: descriptors.style !== 'normal',
    };
  } catch {
    return null;
  }
}

/** Whether the bytes start as a font with TrueType outlines does: not `.otf`, `.woff2` or a page. */
export function isTrueType(bytes: Uint8Array): boolean {
  return bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0;
}

export function readableFont(bytes: Uint8Array): boolean {
  return isTrueType(bytes) && fontInfo(bytes) !== null;
}
