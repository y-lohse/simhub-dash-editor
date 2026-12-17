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
  for (const records of namePlatforms(names)) {
    for (const nameId of ['preferredFamily', 'fontFamily']) {
      const family = localizedName(records, nameId);
      if (family !== undefined) return family;
    }
  }
  return null;
}

function namePlatforms(names: FontNames) {
  return [names.windows, names.macintosh, names.unicode];
}

function localizedName(records: FontNames['windows'], nameId: string): string | undefined {
  const localized = records?.[nameId];
  const name = localized?.en ?? Object.values(localized ?? {})[0];
  return name === '' ? undefined : name;
}

const REGULAR = /(?:[ ._-]+|^)(?:book|normal|regular|roman|upright)$/i;
const STYLE = [
  /^(?:italic|ital|ita|cursive|kursiv)$/i,
  /^(?:oblique|inclined|backslanted|backslant|slanted)$/i,
];
const STRETCH = [
  /^(?:(?:extra|ext)[ ._-]*compressed|ultra[ ._-]*(?:compressed|condensed|cond))$/i,
  /^(?:compressed|(?:extra|ext)[ ._-]*(?:condensed|cond))$/i,
  /^(?:narrow|compact|semi[ ._-]*(?:condensed|cond))$/i,
  /^(?:wide|semi[ ._-]*(?:expanded|extended))$/i,
  /^(?:extra|ext)[ ._-]*(?:expanded|extended)$/i,
  /^ultra[ ._-]*(?:expanded|extended)$/i,
  /^(?:condensed|cond)$/i,
  /^(?:expanded|extended)$/i,
];
const WEIGHT = [
  /^(?:extra|ext|ultra)[ ._-]*thin$/i,
  /^(?:extra|ext|ultra)[ ._-]*light$/i,
  /^semi[ ._-]*light$/i,
  /^(?:semi|demi)[ ._-]*bold$/i,
  /^(?:extra|ext|ultra)[ ._-]*bold$/i,
  /^(?:extra|ext|ultra)[ ._-]*black$/i,
  /^bold$/i,
  /^thin$/i,
  /^light$/i,
  /^medium$/i,
  /^(?:black|heavy|nord)$/i,
  /^demi$/i,
  /^ultra$/i,
];

/** A distinct WWS alias for a legacy family, if one is needed (docs/format/package.md). */
export function deriveWwsFamily(names: FontNames): string | null {
  const platforms = namePlatforms(names);
  if (
    platforms.some(
      (records) => localizedName(records, 'preferredFamily') || localizedName(records, 'wwsFamily'),
    )
  ) {
    return null;
  }
  for (const records of platforms) {
    const family = localizedName(records, 'fontFamily')?.trim();
    if (!family) continue;
    const subfamily = localizedName(records, 'fontSubfamily')?.trim().replace(REGULAR, '') ?? '';
    const combined =
      subfamily && !family.toLowerCase().includes(subfamily.toLowerCase())
        ? `${family} ${subfamily}`
        : family;
    const tokens = combined.match(/[^ ._-]+[ ._-]*/g) ?? [];
    for (const patterns of [STYLE, STRETCH, WEIGHT]) {
      patterns.some((pattern) => stripNameToken(tokens, pattern));
    }
    const derived = tokens.join('').replace(/[ ._-]+$/, '');
    return derived && derived.toLowerCase() !== family.toLowerCase() ? derived : null;
  }
  return null;
}

function stripNameToken(tokens: string[], pattern: RegExp): boolean {
  for (let i = tokens.length - 1; i >= 0; i--) {
    const token = tokens[i]?.replace(/[ ._-]+$/, '') ?? '';
    const previous = tokens[i - 1];
    if (previous !== undefined && pattern.test(previous + token)) {
      tokens.splice(i - 1, 2);
      return true;
    }
    if (pattern.test(token)) {
      tokens.splice(i, 1);
      return true;
    }
  }
  return false;
}
