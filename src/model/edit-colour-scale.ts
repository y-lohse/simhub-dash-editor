// The colour scale of a binding, `Mode` 4: docs/format/simhub-item-model.md, "Colour scale".
import {
  INVALID_VALUES,
  type ColorGradientBindingProps,
  type Item,
  type SimHubObject,
} from './dashboard';
import { formulaBinding, withBinding } from './edit-formula';
import { parseColor } from './color';

/** The keys of a scale, in the order SimHub writes them. */
const SCALE_KEYS = [
  'StartColor',
  'EnableMiddleColor',
  'MiddleColor',
  'MiddleColorValue',
  'EndColor',
  'StartColorValue',
  'EndColorValue',
] as const;

export type ScaleSettings = Partial<Pick<ColorGradientBindingProps, (typeof SCALE_KEYS)[number]>>;

const START_COLOUR = '#FF0000FF';
const MIDDLE_COLOUR = '#FF00FF00';
const END_COLOUR = '#FFFF0000';

/** A new scale, blue to red, over a range that holds `current`, the formula's result if a number. */
export function startingScale(current: number | null): Required<ScaleSettings> {
  const [start, end] = startingRange(current ?? 0);
  return {
    StartColor: START_COLOUR,
    EnableMiddleColor: false,
    MiddleColor: MIDDLE_COLOUR,
    MiddleColorValue: start / 2 + end / 2,
    EndColor: END_COLOUR,
    StartColorValue: start,
    EndColorValue: end,
  };
}

function startingRange(current: number): [number, number] {
  if (current === 0 || !Number.isFinite(current)) return [0, 100];
  // A share of something, such as `[Rpms] / [MaxRpm]`.
  if (current > 0 && current <= 1) return [0, 1];
  const limit = roundAbove(Math.abs(current));
  // Below zero, as a delta goes both ways.
  return current < 0 ? [-limit, limit] : [0, limit];
}

/** The first of 1, 2, 5, 10, 20, … that is not under `value`. */
function roundAbove(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value));
  const round = [1, 2, 5, 10].map((step) => step * power).find((step) => step >= value);
  return round !== undefined && Number.isFinite(round) ? round : value;
}

/** What turns the middle on: a middle that already fits stays as it was. */
export function middleAdded(props: ColorGradientBindingProps): ScaleSettings {
  const { StartColorValue: start, EndColorValue: end, MiddleColor, MiddleColorValue } = props;
  const added: ScaleSettings = { EnableMiddleColor: true };
  if (MiddleColor === undefined || parseColor(MiddleColor) === null) {
    added.MiddleColor = MIDDLE_COLOUR;
  }
  if (start === undefined || end === undefined) {
    if (MiddleColorValue === undefined) added.MiddleColorValue = 0;
  } else if (
    MiddleColorValue === undefined ||
    MiddleColorValue < Math.min(start, end) ||
    MiddleColorValue > Math.max(start, end)
  ) {
    added.MiddleColorValue = start / 2 + end / 2;
  }
  return added;
}

/** The item with the formula of `property` read through `scale`; the item itself without one. */
export function withColourScale<I extends Item>(
  item: I,
  property: string,
  scale: Required<ScaleSettings>,
): I {
  const binding = formulaBinding(item, property);
  if (binding?.kind !== 'Formula') return item;
  const props = beforeMode(withoutScaleKeys(binding.props), scale);
  return withBinding(item, property, {
    ...binding,
    kind: 'ColorGradient',
    props: { ...props, Mode: 4 },
  });
}

/** The item with the formula of `property` giving the colour itself again. */
export function withoutColourScale<I extends Item>(item: I, property: string): I {
  const binding = formulaBinding(item, property);
  if (binding?.kind !== 'ColorGradient') return item;
  return withBinding(item, property, {
    ...binding,
    kind: 'Formula',
    props: { ...withoutScaleKeys(binding.props), Mode: 2 },
  });
}

/** The item with `settings` in the scale of `property`; the item itself when nothing changes. */
export function withScaleSettings<I extends Item>(
  item: I,
  property: string,
  settings: ScaleSettings,
): I {
  const binding = formulaBinding(item, property);
  if (binding?.kind !== 'ColorGradient') return item;
  const entries = Object.entries(settings);
  if (entries.every(([key, value]) => Reflect.get(binding.props, key) === value)) return item;
  const added = Object.fromEntries(entries.filter(([key]) => !Object.hasOwn(binding.props, key)));
  const props = { ...beforeMode(binding.props, added), ...settings };
  return withBinding(item, property, { ...binding, props });
}

/** A copy of `props` with the keys of `added` just before `Mode`. */
function beforeMode<T extends SimHubObject>(props: T, added: object): T {
  const copy = { ...props };
  const keys = Object.keys(copy);
  const moved = keys
    .slice(keys.indexOf('Mode'))
    .map((key): [string, unknown] => [key, Reflect.get(copy, key)]);
  for (const [key] of moved) Reflect.deleteProperty(copy, key);
  return Object.assign(copy, added, Object.fromEntries(moved));
}

/** Also forgets what the file had under these keys that could not be read: export writes it back. */
function withoutScaleKeys<T extends SimHubObject>(props: T): T {
  const copy: T & SimHubObject = { ...props };
  const scaleKeys: readonly string[] = SCALE_KEYS;
  const keys = Object.keys(copy);
  const records = copy[INVALID_VALUES];
  if (records !== undefined) {
    copy[INVALID_VALUES] = records
      .filter((record) => !scaleKeys.includes(record.key))
      .map((record) => {
        let preceding = record.precedingKey;
        // The closest key before it that stays.
        while (preceding !== null && scaleKeys.includes(preceding)) {
          preceding =
            records.find((other) => other.key === preceding)?.precedingKey ??
            keys[keys.indexOf(preceding) - 1] ??
            null;
        }
        return { ...record, precedingKey: preceding };
      });
  }
  for (const key of scaleKeys) Reflect.deleteProperty(copy, key);
  return copy;
}
