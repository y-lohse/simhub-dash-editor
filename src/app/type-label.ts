import type { Item } from '../model/dashboard';
import { typeName } from '../renderer/item-properties';

const TYPE_LABELS: Record<Exclude<Item['kind'], 'Opaque'>, string> = {
  TextItem: 'Text',
  RectangleItem: 'Rectangle',
  EllipseItem: 'Ellipse',
  ImageItem: 'Image',
  Layer: 'Layer',
  GroupItem: 'Group',
  ButtonItem: 'Button',
  GradientItem: 'Gradient',
  LinearGaugeItem: 'Linear gauge',
  ArcGaugeItem: 'Arc gauge',
  WidgetItem: 'Widget',
};

/** The item's type as the property panel names it; the file's own name for an unknown one. */
export function typeLabel(item: Item): string {
  return item.kind === 'Opaque' ? typeName(item) : TYPE_LABELS[item.kind];
}

/** The items' types in the order of the items, with how many there are of each. */
export function typeCounts(items: readonly Item[]): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const label = typeLabel(item);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return counts;
}
