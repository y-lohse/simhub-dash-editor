// Which items show a widget file: docs/format/simhub-item-model.md, "Opening a widget".
import { itemsWithPaths, SCREEN } from './containers';
import {
  ITEM_ID,
  type DashboardFile,
  type DashboardPackage,
  type Item,
  type ItemId,
  type JsonValue,
  type WidgetItem,
} from './dashboard';
import { widgetsByFormula } from './edit-widgets';

/** An item showing a widget file, and where it is. */
export interface WidgetUse {
  readonly fileName: string;
  readonly screenIndex: number;
  readonly path: string;
  readonly id: ItemId;
}

const names = (item: WidgetItem, file: string) =>
  item.props.FileName?.toLowerCase() === file.toLowerCase();

/** Whether the item can show the file: it names it, or a formula says which file it shows. */
export function canShow(item: Item, file: string): item is WidgetItem {
  return (
    item.kind === 'WidgetItem' &&
    (names(item, file) || item.props.Bindings?.['FileName'] !== undefined)
  );
}

/**
 * The items that lead to the widget file, from the outermost: the first item naming it, in the main
 * file or in a widget that the main file shows at any depth. When none leads there from the main
 * file, the first item naming it alone; empty without one.
 */
export function wayToWidget(
  { main, widgets }: DashboardPackage,
  fileName: string,
): readonly WidgetUse[] {
  const files = [main, ...widgets];
  // From each file, how to go one file nearer to the widget.
  const nearer = new Map<string, readonly WidgetUse[]>([[fileName, []]]);
  for (const [target, way] of nearer) {
    for (const file of files) {
      if (nearer.has(file.fileName)) continue;
      const use = firstUse(file, target);
      if (use === undefined) continue;
      if (file === main) return [use, ...way];
      nearer.set(file.fileName, [use, ...way]);
    }
  }
  const direct = [...nearer.values()].find((way) => way.length === 1);
  return direct ?? [];
}

function firstUse({ fileName, dashboard }: DashboardFile, target: string): WidgetUse | undefined {
  for (const [screenIndex, { Items = [] }] of (dashboard.Screens ?? []).entries()) {
    for (const { item, path } of itemsWithPaths(Items, SCREEN)) {
      const id = item[ITEM_ID];
      if (item.kind === 'WidgetItem' && names(item, target) && id !== undefined) {
        return { fileName, screenIndex, path, id };
      }
    }
  }
  return undefined;
}

/** What still uses a widget that is to be deleted. */
export interface WidgetUses {
  /** How many items name it. */
  readonly uses: number;
  /** How many items, of all widgets, get their file from a formula. */
  readonly byFormula: number;
}

export function widgetUses(dashboardPackage: DashboardPackage, fileName: string): WidgetUses {
  return {
    uses: countWidgetUses(dashboardPackage, fileName),
    byFormula: widgetsByFormula(dashboardPackage).length,
  };
}

/** What to say of it; empty when nothing uses the widget. */
export function widgetUsesNotice({ uses, byFormula }: WidgetUses): string {
  const parts: string[] = [];
  if (uses > 0) {
    parts.push(
      uses === 1
        ? 'One item uses this widget. It stays, with a placeholder for the missing widget.'
        : `${String(uses)} items use this widget. They stay, with a placeholder for the missing widget.`,
    );
  }
  if (byFormula > 0) {
    parts.push(
      byFormula === 1
        ? 'A formula chooses the widget of one item, and may choose this one.'
        : `Formulas choose the widget of ${String(byFormula)} items, and may choose this one.`,
    );
  }
  return parts.join(' ');
}

/** How many items name the widget file, in all files, also inside an item of an unknown type. */
export function countWidgetUses({ main, widgets }: DashboardPackage, fileName: string): number {
  const inRaw = (value: JsonValue): number => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return 0;
    const { $type: type, FileName: shown, Childrens: children } = value;
    const own =
      typeof type === 'string' &&
      type.includes('.WidgetItem,') &&
      typeof shown === 'string' &&
      shown.toLowerCase() === fileName.toLowerCase();
    const held = Array.isArray(children) ? children.map(inRaw) : [];
    return held.reduce((sum, count) => sum + count, own ? 1 : 0);
  };
  const ofItem = (item: Item): number => {
    if (item.kind === 'Opaque') return inRaw(item.props);
    return item.kind === 'WidgetItem' && names(item, fileName) ? 1 : 0;
  };
  return [main, ...widgets]
    .flatMap(({ dashboard }) => dashboard.Screens ?? [])
    .flatMap(({ Items = [] }) => itemsWithPaths(Items, SCREEN))
    .reduce((sum, { item }) => sum + ofItem(item), 0);
}
