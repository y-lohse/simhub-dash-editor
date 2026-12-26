import { childItems } from '../model/containers';
import type { DashboardPackage, Item, TextItemProps } from '../model/dashboard';
import { effective, TEXT_ITEM_DEFAULTS } from '../model/defaults';
import type { WeightRange } from '../model/font-info';
import type { LoadedFonts } from './font-faces';

/** Draws text whose `Font` is not one of the dashboard's loaded fonts; always a warning. */
export const FALLBACK_FONT_FAMILY = 'sans-serif';

type FontNames = Pick<LoadedFonts, 'families' | 'simhubNames'>;

export interface ResolvedFont {
  /** A CSS font-family list. */
  family: string;
  weight: number;
  style: 'normal' | 'italic' | 'oblique';
}

// WPF's FontWeights names: docs/format/package.md ("Fonts").
const WEIGHTS = new Map<string, number>([
  ['thin', 100],
  ['extralight', 200],
  ['ultralight', 200],
  ['light', 300],
  ['normal', 400],
  ['regular', 400],
  ['medium', 500],
  ['demibold', 600],
  ['semibold', 600],
  ['bold', 700],
  ['extrabold', 800],
  ['ultrabold', 800],
  ['black', 900],
  ['heavy', 900],
  ['extrablack', 950],
  ['ultrablack', 950],
]);

const STYLES = new Map<string, ResolvedFont['style']>([
  ['normal', 'normal'],
  ['italic', 'italic'],
  ['oblique', 'oblique'],
]);

/**
 * The font a TextItem is drawn with, and the problems that make it differ from what SimHub would
 * use (an unloaded family, an unknown weight or style).
 */
export function resolveFont(
  props: TextItemProps,
  fonts: FontNames,
): { font: ResolvedFont; problems: string[] } {
  const problems: string[] = [];
  const font = {
    family: resolveFamily(props.Font, fonts, problems),
    weight: resolveWeight(effective(props, TEXT_ITEM_DEFAULTS, 'FontWeight'), problems),
    style: resolveStyle(effective(props, TEXT_ITEM_DEFAULTS, 'FontStyle'), problems),
  };
  return { font, problems };
}

/** The CSS font-family list for a TextItem's `Font`, and why it is not one of the loaded fonts. */
export function fontFamilyOf(
  name: string | undefined,
  fonts: FontNames,
): { family: string; problems: string[] } {
  const problems: string[] = [];
  return { family: resolveFamily(name, fonts, problems), problems };
}

function resolveFamily(
  name: string | undefined,
  { families, simhubNames }: FontNames,
  problems: string[],
): string {
  if (name === undefined || name === '') {
    problems.push(`no Font; drawn with ${FALLBACK_FONT_FAMILY}`);
    return FALLBACK_FONT_FAMILY;
  }
  const loaded = families.get(name.toLowerCase());
  const simhubName = simhubNames.get(name.toLowerCase());
  if (simhubName !== undefined) {
    problems.push(
      `Font "${name}", a name SimHub does not know the font by (it knows "${simhubName}"); drawn with ${FALLBACK_FONT_FAMILY}`,
    );
    return FALLBACK_FONT_FAMILY;
  }
  if (loaded === undefined) {
    const loadedNames = families.size === 0 ? 'none' : [...families.values()].sort().join(', ');
    problems.push(
      `Font "${name}", which is not one of the dashboard's loaded fonts (${loadedNames}); drawn with ${FALLBACK_FONT_FAMILY}`,
    );
    return FALLBACK_FONT_FAMILY;
  }
  return `${quoteFamily(loaded)}, ${FALLBACK_FONT_FAMILY}`;
}

function resolveWeight(value: string, problems: string[]): number {
  const named = WEIGHTS.get(value.toLowerCase());
  if (named !== undefined) return named;
  const number = /^\d+$/.test(value) ? Number(value) : NaN;
  if (number >= 1 && number <= 999) return number;
  problems.push(`FontWeight "${value}", which is not a WPF font weight; drawn as Normal`);
  return 400;
}

function resolveStyle(value: string, problems: string[]): ResolvedFont['style'] {
  const known = STYLES.get(value.toLowerCase());
  if (known !== undefined) return known;
  problems.push(`FontStyle "${value}", which is not a WPF font style; drawn as Normal`);
  return 'normal';
}

/** Whether one of a family's faces has the weight `value`, a `FontWeight`. */
export function hasWeight(faces: readonly WeightRange[], value: string): boolean {
  const problems: string[] = [];
  const weight = resolveWeight(value, problems);
  return problems.length === 0 && faces.some(([min, max]) => min <= weight && weight <= max);
}

/** A canvas `font` value; `size` in pixels. */
export function cssFont(font: ResolvedFont, size: number): string {
  return `${font.style} ${String(font.weight)} ${String(size)}px ${font.family}`;
}

function quoteFamily(family: string): string {
  return `"${family.replace(/["\\]/g, '\\$&')}"`;
}

/**
 * The font problems of every TextItem in the package, one warning per distinct problem in each
 * `.djson`: the main file first, then the widgets by name.
 */
export function fontWarnings(dashboardPackage: DashboardPackage, fonts: LoadedFonts): string[] {
  const widgets = [...dashboardPackage.widgets].sort((a, b) =>
    a.fileName.localeCompare(b.fileName),
  );
  return [dashboardPackage.main, ...widgets].flatMap((file) => {
    const counts = new Map<string, number>();
    const visit = (items: Item[]) => {
      for (const item of items) {
        if (item.kind === 'TextItem') {
          for (const problem of resolveFont(item.props, fonts).problems) {
            counts.set(problem, (counts.get(problem) ?? 0) + 1);
          }
        } else {
          visit(childItems(item));
        }
      }
    };
    for (const screen of file.dashboard.Screens ?? []) visit(screen.Items ?? []);
    return [...counts].map(
      ([problem, count]) =>
        `${file.fileName}: ${String(count)} ${count === 1 ? 'text item has' : 'text items have'} ${problem}.`,
    );
  });
}
