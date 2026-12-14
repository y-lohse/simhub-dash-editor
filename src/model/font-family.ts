import { parse, type FontNames } from 'opentype.js';

/**
 * The family name in a font file's name table, or null when the bytes are not a readable font.
 * Which name is used: docs/format/package.md ("Fonts").
 */
export function readFontFamily(bytes: Uint8Array): string | null {
  let names: FontNames;
  try {
    // A copy, so the buffer holds exactly these bytes (a view's `.buffer` can be larger).
    names = parse(new Uint8Array(bytes).buffer).names;
  } catch {
    return null;
  }
  for (const records of [names.windows, names.macintosh, names.unicode]) {
    for (const nameId of ['preferredFamily', 'fontFamily']) {
      const localized = records?.[nameId];
      const family = localized?.en ?? Object.values(localized ?? {})[0];
      if (family !== undefined && family !== '') return family;
    }
  }
  return null;
}
