import { parse, type FontTables } from 'opentype.js';
import type { FontFile } from '../model/dashboard';
import { FALLBACK_FONT_FAMILY } from './font-resolution';

export interface FaceDescriptors {
  /** A single weight, or `min max` for a variable font with a `wght` axis. */
  weight: string;
  style: 'normal' | 'italic' | 'oblique';
}

// OS/2 fsSelection bits.
const ITALIC = 1 << 0;
const OBLIQUE = 1 << 9;

/**
 * The weight and style the browser should match this face by, read from the font's tables;
 * null when the bytes are not a readable font.
 */
export function faceDescriptors(bytes: Uint8Array): FaceDescriptors | null {
  let tables: FontTables;
  try {
    // A copy, so the buffer holds exactly these bytes (a view's `.buffer` can be larger).
    tables = parse(new Uint8Array(bytes).buffer).tables;
  } catch {
    return null;
  }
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

export interface LoadedFonts {
  /** Families with at least one face loaded: lower-cased name → name as in the font file. */
  families: ReadonlyMap<string, string>;
  /** Added to the font set; `unloadFonts` removes them. */
  faces: FontFace[];
  /** Fonts the browser could not load. */
  warnings: string[];
}

/**
 * Loads the dashboard's fonts into `fontSet` (`document.fonts`) and resolves once every one has
 * loaded or failed, so text drawn afterwards uses them. A font whose family could not be read is
 * skipped: import already reported it.
 */
export async function loadFonts(fonts: FontFile[], fontSet: FontFaceSet): Promise<LoadedFonts> {
  const families = new Map<string, string>();
  const faces: FontFace[] = [];
  const warnings: string[] = [];
  const results = await Promise.all(fonts.map(loadFace));
  for (const result of results) {
    if (result === null) continue;
    if (!result.ok) {
      warnings.push(result.warning);
      continue;
    }
    fontSet.add(result.face);
    faces.push(result.face);
    families.set(result.family.toLowerCase(), result.family);
  }
  return { families, faces, warnings };
}

/** Removes the faces `loadFonts` added. */
export function unloadFonts(fonts: LoadedFonts, fontSet: FontFaceSet): void {
  for (const face of fonts.faces) fontSet.delete(face);
}

type FaceResult = { ok: true; family: string; face: FontFace } | { ok: false; warning: string };

async function loadFace(font: FontFile): Promise<FaceResult | null> {
  const { family } = font;
  if (family === null) return null;
  const failed = (reason: string): FaceResult => ({
    ok: false,
    warning: `"${font.path}" (${family}) cannot be loaded: ${reason}. Text using it is drawn with ${FALLBACK_FONT_FAMILY}.`,
  });
  const descriptors = faceDescriptors(font.bytes);
  if (descriptors === null) return failed('its tables cannot be read');
  try {
    const face = new FontFace(family, new Uint8Array(font.bytes), descriptors);
    await face.load();
    return { ok: true, family, face };
  } catch (error) {
    return failed(`the browser rejected it (${String(error)})`);
  }
}
