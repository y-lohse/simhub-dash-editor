import { parse, type FontNames } from 'opentype.js';

/**
 * The family name in a font file's name table, or null when the bytes are not a readable font.
 * Which name is used: docs/format/package.md ("Fonts").
 */
export function readFontFamily(bytes: Uint8Array): string | null {
  try {
    // A copy, so the buffer holds exactly these bytes (a view's `.buffer` can be larger).
    return familyOf(parse(new Uint8Array(bytes).buffer).names);
  } catch {
    return null;
  }
}

/** The typographic family of a name table, else its family; null when it has neither. */
export function familyOf(names: FontNames): string | null {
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

/** Words of a name, and what they say of the font. */
interface Term {
  readonly pattern: RegExp;
  readonly value: number;
}

const REGULAR = /(?:[ ._-]+|^)(?:book|normal|regular|roman|upright)$/i;
/** The values are not used: a file says itself whether it is italic. */
const STYLE: readonly Term[] = [
  { pattern: /^(?:italic|ital|ita|cursive|kursiv)$/i, value: 0 },
  { pattern: /^(?:oblique|inclined|backslanted|backslant|slanted)$/i, value: 0 },
];
/** The values are OS/2 width classes. */
const STRETCH: readonly Term[] = [
  {
    pattern: /^(?:(?:extra|ext)[ ._-]*compressed|ultra[ ._-]*(?:compressed|condensed|cond))$/i,
    value: 1,
  },
  { pattern: /^(?:compressed|(?:extra|ext)[ ._-]*(?:condensed|cond))$/i, value: 2 },
  { pattern: /^(?:narrow|compact|semi[ ._-]*(?:condensed|cond))$/i, value: 4 },
  { pattern: /^(?:wide|semi[ ._-]*(?:expanded|extended))$/i, value: 6 },
  { pattern: /^(?:extra|ext)[ ._-]*(?:expanded|extended)$/i, value: 8 },
  { pattern: /^ultra[ ._-]*(?:expanded|extended)$/i, value: 9 },
  { pattern: /^(?:condensed|cond)$/i, value: 3 },
  { pattern: /^(?:expanded|extended)$/i, value: 7 },
];
const WEIGHT: readonly Term[] = [
  { pattern: /^(?:extra|ext|ultra)[ ._-]*thin$/i, value: 100 },
  { pattern: /^(?:extra|ext|ultra)[ ._-]*light$/i, value: 200 },
  { pattern: /^semi[ ._-]*light$/i, value: 350 },
  { pattern: /^(?:semi|demi)[ ._-]*bold$/i, value: 600 },
  { pattern: /^(?:extra|ext|ultra)[ ._-]*bold$/i, value: 800 },
  { pattern: /^(?:extra|ext|ultra)[ ._-]*black$/i, value: 950 },
  { pattern: /^bold$/i, value: 700 },
  { pattern: /^thin$/i, value: 100 },
  { pattern: /^light$/i, value: 300 },
  { pattern: /^medium$/i, value: 500 },
  { pattern: /^(?:black|heavy|nord)$/i, value: 900 },
  { pattern: /^demi$/i, value: 600 },
  { pattern: /^ultra$/i, value: 800 },
];

export interface WwsFamily {
  readonly family: string;
  /** The OS/2 width class and the weight its names say; null when they say none. */
  readonly widthClass: number | null;
  readonly weight: number | null;
}

/**
 * The weight-stretch-style family SimHub puts a font in, when that is not the family in its name
 * table (docs/format/package.md).
 */
export function deriveWwsFamily(names: FontNames): WwsFamily | null {
  const platforms = namePlatforms(names);
  if (platforms.some((records) => localizedName(records, 'wwsFamily'))) return null;
  const typographic = platforms.some((records) => localizedName(records, 'preferredFamily'));
  for (const records of platforms) {
    const read = (nameId: string) => localizedName(records, nameId)?.trim();
    const family = read(typographic ? 'preferredFamily' : 'fontFamily');
    if (!family) continue;
    const face = (typographic ? read('preferredSubfamily') : undefined) ?? read('fontSubfamily');
    const subfamily = face?.replace(REGULAR, '') ?? '';
    const combined =
      subfamily && !family.toLowerCase().includes(subfamily.toLowerCase())
        ? `${family} ${subfamily}`
        : family;
    const tokens = combined.match(/[^ ._-]+[ ._-]*/g) ?? [];
    stripTerm(tokens, STYLE);
    const widthClass = stripTerm(tokens, STRETCH);
    const weight = stripTerm(tokens, WEIGHT);
    const derived = tokens.join('').replace(/[ ._-]+$/, '');
    return derived && derived.toLowerCase() !== family.toLowerCase()
      ? { family: derived, widthClass, weight }
      : null;
  }
  return null;
}

/** Takes the first of `terms` that is there out of `tokens`, and gives its value. */
function stripTerm(tokens: string[], terms: readonly Term[]): number | null {
  for (const { pattern, value } of terms) {
    for (let i = tokens.length - 1; i >= 0; i--) {
      const token = tokens[i]?.replace(/[ ._-]+$/, '') ?? '';
      const previous = tokens[i - 1];
      if (previous !== undefined && pattern.test(previous + token)) {
        tokens.splice(i - 1, 2);
        return value;
      }
      if (pattern.test(token)) {
        tokens.splice(i, 1);
        return value;
      }
    }
  }
  return null;
}
