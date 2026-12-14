import type { Bindings, Item } from '../model/dashboard';

/** The item's kind, or the raw `$type` of an item the model does not understand. */
export function itemType(item: Item): string {
  if (item.kind !== 'Opaque') return item.kind;
  const type = item.props['$type'];
  return typeof type === 'string' ? `unsupported: ${type}` : 'unsupported: no $type';
}

export function itemName(item: Item): string | undefined {
  const name = item.props['Name'];
  return typeof name === 'string' ? name : undefined;
}

const baseKeys = ['Visible', 'Opacity', 'Rotation'] as const;
const drawableKeys = ['Left', 'Top', 'Width', 'Height', ...baseKeys] as const;

/** The item's main properties that the file sets, formatted `Key: value`. */
export function keyProperties(item: Item): string[] {
  switch (item.kind) {
    case 'TextItem':
      return present(item.props, [...drawableKeys, 'Text', 'Font', 'FontSize']);
    case 'ImageItem':
      return present(item.props, [...drawableKeys, 'Image']);
    case 'Layer':
      return present(item.props, [...baseKeys, 'Repetitions']);
    case 'LinearGaugeItem':
      return present(item.props, [...drawableKeys, 'Value', 'Minimum', 'Maximum']);
    case 'WidgetItem':
      return present(item.props, [...drawableKeys, 'FileName', 'InitialScreenIndex']);
    case 'RectangleItem':
    case 'EllipseItem':
    case 'GroupItem':
    case 'GradientItem':
      return present(item.props, [...drawableKeys]);
    case 'Opaque':
      return [];
  }
}

function present<P extends object>(props: P, keys: (keyof P & string)[]): string[] {
  return keys
    .filter((key) => props[key] !== undefined)
    .map((key) => `${key}: ${JSON.stringify(props[key])}`);
}

/**
 * Bound properties of the item itself, its `BorderStyle` and its `TextPadding`; null for an item
 * the model does not understand, whose bindings are never read.
 */
export function bindingCount(item: Item): number | null {
  if (item.kind === 'Opaque') return null;
  const count = (bindings: Bindings | undefined) => Object.keys(bindings ?? {}).length;
  let total = count(item.props.Bindings);
  if (item.kind !== 'Layer') total += count(item.props.BorderStyle?.Bindings);
  if (item.kind === 'TextItem') total += count(item.props.TextPadding?.Bindings);
  return total;
}

/** Children of a `Layer` or `GroupItem`; an unsupported item's children stay raw JSON. */
export function childItems(item: Item): Item[] {
  return item.kind === 'Layer' || item.kind === 'GroupItem' ? (item.props.Childrens ?? []) : [];
}
