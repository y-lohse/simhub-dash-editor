// Reading, writing and removing one key of an item or of one of its sub-objects, keeping every
// other key and the key order (docs/decisions/0005-model-representation.md).
import {
  INVALID_VALUES,
  type BorderStyle,
  type InvalidValue,
  type Item,
  type JsonValue,
  type MarginStyle,
  type OpaqueItem,
  type PaddingStyle,
  type SimHubObject,
} from './dashboard';
import {
  ARC_GAUGE_ITEM_DEFAULTS,
  BORDER_STYLE_DEFAULTS,
  BUTTON_ITEM_DEFAULTS,
  DRAWABLE_ITEM_DEFAULTS,
  GROUP_ITEM_DEFAULTS,
  IMAGE_ITEM_DEFAULTS,
  LAYER_DEFAULTS,
  MARGIN_STYLE_DEFAULTS,
  PADDING_STYLE_DEFAULTS,
  TEXT_ITEM_DEFAULTS,
} from './defaults';

type KeysOf<T> = T extends unknown
  ? Exclude<Extract<keyof T, string>, '$type' | 'Bindings'>
  : never;

/** A key of an item, or of a sub-object of it (`BorderStyle.BorderColor`). */
export type SettingKey =
  | KeysOf<Exclude<Item, OpaqueItem>['props']>
  | `BorderStyle.${KeysOf<BorderStyle>}`
  | `TextPadding.${KeysOf<PaddingStyle>}`
  | `GroupPadding.${KeysOf<PaddingStyle>}`
  | `ChildsMargin.${KeysOf<MarginStyle>}`;

export type SettingValue = string | number | boolean;

/** What the file holds under a key: a value, one of the wrong type, or nothing. */
export type SettingState =
  | { readonly state: 'set'; readonly value: unknown }
  | { readonly state: 'invalid'; readonly value: JsonValue }
  | { readonly state: 'absent' };

const ITEM_DEFAULTS_BY_KIND: Readonly<Record<Exclude<Item['kind'], 'Opaque'>, object>> = {
  TextItem: { ...DRAWABLE_ITEM_DEFAULTS, ...TEXT_ITEM_DEFAULTS },
  RectangleItem: DRAWABLE_ITEM_DEFAULTS,
  EllipseItem: DRAWABLE_ITEM_DEFAULTS,
  ImageItem: { ...DRAWABLE_ITEM_DEFAULTS, ...IMAGE_ITEM_DEFAULTS },
  Layer: LAYER_DEFAULTS,
  GroupItem: GROUP_ITEM_DEFAULTS,
  ButtonItem: BUTTON_ITEM_DEFAULTS,
  GradientItem: DRAWABLE_ITEM_DEFAULTS,
  LinearGaugeItem: DRAWABLE_ITEM_DEFAULTS,
  ArcGaugeItem: ARC_GAUGE_ITEM_DEFAULTS,
  WidgetItem: DRAWABLE_ITEM_DEFAULTS,
};

const SUB_OBJECT_DEFAULTS = new Map<string, object>([
  ['BorderStyle', BORDER_STYLE_DEFAULTS],
  ['TextPadding', PADDING_STYLE_DEFAULTS],
  ['GroupPadding', PADDING_STYLE_DEFAULTS],
  ['ChildsMargin', MARGIN_STYLE_DEFAULTS],
]);

/** SimHub's default for a key the file omits; undefined when it is not known. */
export function settingDefault(kind: Item['kind'], key: SettingKey): SettingValue | undefined {
  if (kind === 'Opaque') return undefined;
  const { parent, name } = splitKey(key);
  const defaults = parent === null ? ITEM_DEFAULTS_BY_KIND[kind] : SUB_OBJECT_DEFAULTS.get(parent);
  const value: unknown = defaults === undefined ? undefined : Reflect.get(defaults, name);
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? value
    : undefined;
}

export function settingState(item: Item, key: SettingKey): SettingState {
  const { parent, name } = splitKey(key);
  if (parent === null) return stateIn(item.props, name);
  const sub = stateIn(item.props, parent);
  return sub.state === 'invalid' ? sub : stateIn(subObject(item, parent), name);
}

/** The item with `key` holding `value`; the item itself when it already does. */
export function withSetting<I extends Item>(item: I, key: SettingKey, value: SettingValue): I {
  const current = settingState(item, key);
  if (current.state === 'set' && current.value === value) return item;
  const { parent, name } = splitKey(key);
  if (parent === null) return { ...item, props: withKey(item.props, name, value) };
  return {
    ...item,
    props: withKey(item.props, parent, withKey(subObject(item, parent), name, value)),
  };
}

/** The item without `key`; the item itself when the file does not have it. */
export function withoutSetting<I extends Item>(item: I, key: SettingKey): I {
  if (settingState(item, key).state === 'absent') return item;
  const { parent, name } = splitKey(key);
  if (parent === null) return { ...item, props: withoutKey(item.props, name) };
  const sub = withoutKey(subObject(item, parent), name);
  // Writing a setting can add these objects, so removing their last key takes them away again.
  const emptied =
    (parent === 'BorderStyle' || parent === 'TextPadding') &&
    Object.keys(sub).length === 0 &&
    (invalidValues(sub)?.length ?? 0) === 0;
  return {
    ...item,
    props: emptied ? withoutKey(item.props, parent) : withKey(item.props, parent, sub),
  };
}

function splitKey(key: SettingKey): { parent: string | null; name: string } {
  const dot = key.indexOf('.');
  return dot < 0
    ? { parent: null, name: key }
    : { parent: key.slice(0, dot), name: key.slice(dot + 1) };
}

function subObject(item: Item, parent: string): object {
  const sub: unknown = Reflect.get(item.props, parent);
  return typeof sub === 'object' && sub !== null ? sub : {};
}

function invalidValues(object: SimHubObject): InvalidValue[] | undefined {
  return object[INVALID_VALUES];
}

function stateIn(object: object, key: string): SettingState {
  if (Object.hasOwn(object, key)) return { state: 'set', value: Reflect.get(object, key) };
  const record = invalidValues(object)?.find((candidate) => candidate.key === key);
  return record === undefined ? { state: 'absent' } : { state: 'invalid', value: record.value };
}

/** A new key goes at the end, one replacing an invalid value where the file had that one. */
function withKey<T extends object>(object: T, key: string, value: unknown): T {
  const copy: T & SimHubObject = { ...object };
  const records = invalidValues(copy) ?? [];
  const record = records.find((candidate) => candidate.key === key);
  const keys = Object.keys(copy);
  Reflect.set(copy, key, value);
  if (record === undefined) return copy;
  copy[INVALID_VALUES] = records.filter((candidate) => candidate !== record);
  const { precedingKey } = record;
  const previous = precedingKey === null ? -1 : keys.indexOf(precedingKey);
  if (precedingKey !== null && previous < 0) return copy;
  for (const later of keys.slice(previous + 1)) {
    const moved: unknown = Reflect.get(copy, later);
    Reflect.deleteProperty(copy, later);
    Reflect.set(copy, later, moved);
  }
  return copy;
}

/** Also drops the invalid value recorded for `key`, which export would otherwise write back. */
function withoutKey<T extends object>(object: T, key: string): T {
  const copy: T & SimHubObject = { ...object };
  const records = invalidValues(copy) ?? [];
  const keys = Object.keys(copy);
  const index = keys.indexOf(key);
  const before =
    index < 0
      ? (records.find((record) => record.key === key)?.precedingKey ?? null)
      : (keys[index - 1] ?? null);
  Reflect.deleteProperty(copy, key);
  if (records.length > 0) {
    copy[INVALID_VALUES] = records
      .filter((record) => record.key !== key)
      .map((record) =>
        record.precedingKey === key ? { ...record, precedingKey: before } : record,
      );
  }
  return copy;
}
