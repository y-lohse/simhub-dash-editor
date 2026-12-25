// The weights and italics of a family to tick: what Google has, and what the dashboard holds.
import type { FontFile } from '../model/dashboard';
import { fontPath } from '../model/edit-fonts';
import { fontInfo, type WeightRange } from '../model/font-info';
import type { GoogleFile } from './google-fonts';

export interface FontOption {
  readonly key: string;
  readonly label: string;
  readonly weights: WeightRange;
  readonly italic: boolean;
  /** Null for a file that only the dashboard has. */
  readonly source: GoogleFile | null;
  /** The dashboard's files of this weight. */
  readonly held: readonly FontFile[];
}

// As in the list of weights of a text.
const WEIGHT_NAMES = new Map([
  [100, 'Thin'],
  [200, 'ExtraLight'],
  [300, 'Light'],
  [400, 'Regular'],
  [500, 'Medium'],
  [600, 'SemiBold'],
  [700, 'Bold'],
  [800, 'ExtraBold'],
  [900, 'Black'],
  [950, 'ExtraBlack'],
]);

const weightName = (weight: number) => WEIGHT_NAMES.get(weight) ?? `Weight ${String(weight)}`;

export function weightsLabel([min, max]: WeightRange, italic: boolean): string {
  if (min === max) {
    if (!italic) return weightName(min);
    return min === 400 ? 'Italic' : `${weightName(min)} italic`;
  }
  return `${italic ? 'Italic' : 'Upright'}, all weights from ${weightName(min)} to ${weightName(max)}`;
}

/** Lightest first, each weight before its italic. */
export function fontOptions(
  files: readonly GoogleFile[],
  held: readonly FontFile[],
): readonly FontOption[] {
  const left = new Set(held);
  const offered = files.map((source): FontOption => {
    const { fileName, weights, italic } = source;
    const same = held.filter((font) => {
      if (font.path.toLowerCase() === fontPath(fileName).toLowerCase()) return true;
      const info = fontInfo(font.bytes);
      return info?.italic === italic && String(info.weights) === String(weights);
    });
    for (const font of same) left.delete(font);
    const label = weightsLabel(weights, italic);
    return { key: fileName, label, weights, italic, source, held: same };
  });
  const own = [...left].map((font): FontOption => {
    const { weights, italic } = fontInfo(font.bytes) ?? { weights: [400, 400], italic: false };
    const label = `${weightsLabel(weights, italic)} (${font.path.replace(/^.*\//, '')})`;
    return { key: font.path, label, weights, italic, source: null, held: [font] };
  });
  return [...offered, ...own].sort(
    (a, b) =>
      a.weights[0] - b.weights[0] ||
      a.weights[1] - b.weights[1] ||
      Number(a.italic) - Number(b.italic),
  );
}

/** What is ticked at first: what the dashboard holds, else Regular and Bold, else the nearest. */
export function firstTicks(options: readonly FontOption[]): ReadonlySet<string> {
  const held = options.filter((option) => option.held.length > 0);
  if (held.length > 0) return new Set(held.map(({ key }) => key));
  const has = ({ weights: [min, max] }: FontOption, weight: number) =>
    min <= weight && weight <= max;
  const upright = options.filter((option) => !option.italic);
  const both = upright.find((option) => has(option, 400) && has(option, 700));
  if (both !== undefined) return new Set([both.key]);
  const common = upright.filter((option) => has(option, 400) || has(option, 700));
  if (common.length > 0) return new Set(common.map(({ key }) => key));
  const [nearest] = [...(upright.length > 0 ? upright : options)].sort(
    (a, b) => Math.abs(a.weights[0] - 400) - Math.abs(b.weights[0] - 400),
  );
  return new Set(nearest === undefined ? [] : [nearest.key]);
}
