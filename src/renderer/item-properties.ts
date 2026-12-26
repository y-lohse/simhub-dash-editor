import type { Item, JsonValue } from '../model/dashboard';
import type { Box } from './geometry';

/** The common item keys the renderer reads (docs/format/simhub-item-model.md); a Layer has no box keys. */
export interface SharedProperties {
  Name?: string;
  Visible?: boolean;
  Opacity?: number;
  Rotation?: number;
  SkewAngleX?: number;
  SkewAngleY?: number;
  Left?: number;
  Top?: number;
  Width?: number;
  Height?: number;
}

/**
 * Read from the item's props; for an opaque item, from its raw JSON, keeping only values of the
 * declared JSON type (the exception for the renderer in decision 0005).
 */
export function sharedProperties(item: Item): SharedProperties {
  if (item.kind !== 'Opaque') return item.props;
  const raw = item.props;
  return {
    Name: stringOf(raw['Name']),
    Visible: booleanOf(raw['Visible']),
    Opacity: numberOf(raw['Opacity']),
    Rotation: numberOf(raw['Rotation']),
    SkewAngleX: numberOf(raw['SkewAngleX']),
    SkewAngleY: numberOf(raw['SkewAngleY']),
    Left: numberOf(raw['Left']),
    Top: numberOf(raw['Top']),
    Width: numberOf(raw['Width']),
    Height: numberOf(raw['Height']),
  };
}

const BOX_KEYS = ['Left', 'Top', 'Width', 'Height'] as const;

/** The item's own box, or the box keys it lacks. */
export function ownBox(
  props: SharedProperties,
): { ok: true; box: Box } | { ok: false; missing: string[] } {
  const { Left, Top, Width, Height } = props;
  if (Left === undefined || Top === undefined || Width === undefined || Height === undefined) {
    return { ok: false, missing: BOX_KEYS.filter((key) => props[key] === undefined) };
  }
  return { ok: true, box: { left: Left, top: Top, width: Width, height: Height } };
}

const MODELS_TYPE =
  /^SimHub\.Plugins\.OutputPlugins\.GraphicalDash\.Models\.(\w+), SimHub\.Plugins$/;

/** The SimHub type name (`TextItem`, `DialGaugeItem`…), also for items the model does not know. */
export function typeName(item: Item): string {
  if (item.kind !== 'Opaque') return item.kind;
  const type = item.props['$type'];
  if (typeof type !== 'string') return 'Item without $type';
  return MODELS_TYPE.exec(type)?.[1] ?? type;
}

/** How warnings name an item. */
export function itemLabel(item: Item): string {
  const name = sharedProperties(item).Name;
  return name === undefined || name === ''
    ? `${typeName(item)} (unnamed)`
    : `${typeName(item)} "${name}"`;
}

function stringOf(value: JsonValue | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function booleanOf(value: JsonValue | undefined): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function numberOf(value: JsonValue | undefined): number | undefined {
  return typeof value === 'number' ? value : undefined;
}
