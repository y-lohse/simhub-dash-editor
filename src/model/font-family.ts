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
const STYLE =
  /^(?:italic|ital|ita|cursive|kursiv|oblique|inclined|backslanted|backslant|slanted)$/i;
const STRETCH =
  /^(?:(?:ultra|extra|ext|semi)?[ ._-]*(?:condensed|cond|compressed|expanded|extended)|narrow|compact|wide)$/i;
const WEIGHT =
  /^(?:(?:ultra|extra|ext|semi|demi)?[ ._-]*(?:thin|light|bold|black|heavy)|medium|demi|nord)$/i;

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
    for (const pattern of [STYLE, STRETCH, WEIGHT]) {
      stripNameToken(tokens, pattern);
    }
    const derived = tokens.join('').replace(/[ ._-]+$/, '');
    return derived && derived.toLowerCase() !== family.toLowerCase() ? derived : null;
  }
  return null;
}

function stripNameToken(tokens: string[], pattern: RegExp): void {
  for (let i = tokens.length - 1; i >= 0; i--) {
    const token = tokens[i]?.replace(/[ ._-]+$/, '') ?? '';
    const previous = tokens[i - 1];
    if (previous !== undefined && pattern.test(previous + token)) {
      tokens.splice(i - 1, 2);
      return;
    }
    if (pattern.test(token)) {
      tokens.splice(i, 1);
      return;
    }
  }
}
