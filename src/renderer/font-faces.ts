import { parse, type Font, type FontTables } from 'opentype.js';
import type { FontFile } from '../model/dashboard';
import { deriveWwsFamily } from '../model/font-family';
import { FALLBACK_FONT_FAMILY } from './font-resolution';

export interface FaceDescriptors {
  /** A single weight, or `min max` for a variable font with a `wght` axis. */
  weight: string;
  style: 'normal' | 'italic' | 'oblique';
}

// OS/2 fsSelection bits.
const ITALIC = 1 << 0;
const USE_TYPO_METRICS = 1 << 7;
const OBLIQUE = 1 << 9;

/** Null when the bytes are not a font opentype.js can read. */
function readFace(bytes: Uint8Array): Font | null {
  try {
    // A copy, so the buffer holds exactly these bytes (a view's `.buffer` can be larger).
    return parse(new Uint8Array(bytes).buffer);
  } catch {
    return null;
  }
}

/**
 * The weight and style the browser should match this face by, read from the font's tables;
 * null when the bytes are not a readable font.
 */
export function faceDescriptors(bytes: Uint8Array): FaceDescriptors | null {
  const font = readFace(bytes);
  return font === null ? null : descriptorsOf(font.tables);
}

function descriptorsOf(tables: FontTables): FaceDescriptors {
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

/** WPF's line metrics for a font, in ems: docs/format/simhub-item-model.md ("TextItem layout"). */
export interface LineMetrics {
  /** From the top of a line to its baseline. */
  baseline: number;
  /** The height of a line. */
  lineSpacing: number;
}

/** The line metrics WPF derives from a face's tables; null when a table it needs is missing. */
export function lineMetrics(tables: FontTables): LineMetrics | null {
  const { head, hhea, os2 } = tables;
  if (head === undefined || hhea === undefined || os2 === undefined || head.unitsPerEm <= 0) {
    return null;
  }
  const useTypo = (os2.fsSelection & USE_TYPO_METRICS) !== 0;
  const ascent = useTypo ? os2.sTypoAscender : os2.usWinAscent;
  const descent = useTypo ? -os2.sTypoDescender : os2.usWinDescent;
  const lineGap = useTypo
    ? os2.sTypoLineGap
    : Math.max(0, hhea.ascender - hhea.descender + hhea.lineGap - (ascent + descent));
  return {
    baseline: (ascent + lineGap / 2) / head.unitsPerEm,
    lineSpacing: (ascent + descent + lineGap) / head.unitsPerEm,
  };
}

export type WeightRange = readonly [min: number, max: number];

export interface LoadedFonts {
  /** Families with at least one face loaded: lower-cased name → CSS family name. */
  families: ReadonlyMap<string, string>;
  /**
   * The names to choose from, one per family. A font file known by two names is offered by the
   * derived one, which SimHub writes: docs/format/package.md, "Fonts".
   */
  offered: readonly string[];
  /**
   * Lower-cased family name → the line metrics of its face closest to Normal weight and style,
   * which WPF uses for every face of the family; absent when that face's tables cannot be read.
   */
  lineMetrics: ReadonlyMap<string, LineMetrics>;
  /** Lower-cased family name → the lowest and highest weight of each of its faces. */
  weights: ReadonlyMap<string, readonly WeightRange[]>;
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
  const regularFaces = new Map<string, LoadedFace>();
  const weights = new Map<string, WeightRange[]>();
  const faces: FontFace[] = [];
  const warnings: string[] = [];
  const loaded = await Promise.all(fonts.map(loadFace));
  const offered = new Map<string, string>();
  const names = new Set(
    loaded.flatMap(({ direct }) => (direct?.ok ? [direct.family.toLowerCase()] : [])),
  );
  for (const { direct, derived } of loaded) {
    if (direct !== null) register(direct);
    const alias =
      derived !== null && !names.has(derived.family.toLowerCase()) ? derived.result : null;
    if (alias !== null) register(alias);
    const offer = alias?.ok ? alias : direct;
    if (offer?.ok) offered.set(offer.family.toLowerCase(), offer.family);
  }
  function register(result: FaceResult): void {
    if (!result.ok) {
      warnings.push(result.warning);
      return;
    }
    fontSet.add(result.face);
    faces.push(result.face);
    const key = result.family.toLowerCase();
    families.set(key, result.family);
    weights.set(key, [...(weights.get(key) ?? []), weightRange(result.descriptors)]);
    const regular = regularFaces.get(key);
    if (regular === undefined || distanceFromRegular(result) < distanceFromRegular(regular)) {
      regularFaces.set(key, result);
    }
  }
  const metrics = new Map<string, LineMetrics>();
  for (const [key, face] of regularFaces) {
    if (face.lineMetrics !== null) {
      metrics.set(key, face.lineMetrics);
    } else {
      warnings.push(
        `${face.family} has no line metrics SimHub would read (head, hhea and OS/2 tables); its text uses the browser's line height.`,
      );
    }
  }
  return {
    families,
    offered: [...offered.values()],
    lineMetrics: metrics,
    weights,
    faces,
    warnings,
  };
}

// Upright before italic or oblique, then the weight nearest to 400.
function distanceFromRegular({ descriptors }: LoadedFace): number {
  const [min, max] = weightRange(descriptors);
  const weightDistance = 400 < min ? min - 400 : 400 > max ? 400 - max : 0;
  return (descriptors.style === 'normal' ? 0 : 1000) + weightDistance;
}

function weightRange({ weight }: FaceDescriptors): WeightRange {
  const [min = 400, max = min] = weight.split(' ').map(Number);
  return [min, max];
}

/** Removes the faces `loadFonts` added. */
export function unloadFonts(fonts: LoadedFonts, fontSet: FontFaceSet): void {
  for (const face of fonts.faces) fontSet.delete(face);
}

interface LoadedFace {
  ok: true;
  family: string;
  face: FontFace;
  descriptors: FaceDescriptors;
  lineMetrics: LineMetrics | null;
}

type FaceResult = LoadedFace | { ok: false; warning: string };

const STRETCH_PERCENT = [50, 62.5, 75, 87.5, 100, 112.5, 125, 150, 200];

async function loadFace(font: FontFile): Promise<{
  direct: FaceResult | null;
  derived: { family: string; result: FaceResult } | null;
}> {
  if (font.family === null) return { direct: null, derived: null };
  const parsed = readFace(font.bytes);
  const direct = await loadNamedFace(font, font.family, parsed, false);
  if (!direct.ok || parsed === null) return { direct, derived: null };
  const family = deriveWwsFamily(parsed.names);
  const derived =
    family === null ? null : { family, result: await loadNamedFace(font, family, parsed, true) };
  return { direct, derived };
}

async function loadNamedFace(
  font: FontFile,
  family: string,
  parsed: Font | null,
  derived: boolean,
): Promise<FaceResult> {
  const failed = (reason: string): FaceResult => ({
    ok: false,
    warning: `"${font.path}" (${family}) cannot be loaded: ${reason}. Text using it is drawn with ${FALLBACK_FONT_FAMILY}.`,
  });
  if (parsed === null) return failed('its tables cannot be read');
  const { tables } = parsed;
  const descriptors = descriptorsOf(tables);
  const width = STRETCH_PERCENT[(tables.os2?.usWidthClass ?? 5) - 1] ?? 100;
  try {
    const face = new FontFace(
      family,
      new Uint8Array(font.bytes),
      derived ? { ...descriptors, stretch: `${String(width)}%` } : descriptors,
    );
    await face.load();
    return { ok: true, family, face, descriptors, lineMetrics: lineMetrics(tables) };
  } catch (error) {
    return failed(`the browser rejected it (${String(error)})`);
  }
}
