// What turning the selected items into a widget does, and what to say of it before it is done:
// docs/decisions/0034-turning-items-into-a-widget.md.
import { childItems, containerOf, itemAtPath, SCREEN } from '../model/containers';
import type { DashboardPackage, Item } from '../model/dashboard';
import type { Box } from '../model/geometry';
import { wholePixels } from '../model/group-items';
import { MAX_DASHBOARD_SIZE } from '../model/new-dashboard';
import {
  formulasAtRisk,
  repeatedLayersAround,
  type ItemsForWidget,
} from '../model/selection-to-widget';
import type { FormulaAtRisk } from '../model/widget-formulas';
import { IDENTITY, multiply, translation, unionBox } from '../renderer/geometry';
import { contentsMatrix } from '../renderer/kept-places';
import { lineUpNotice, type ShownItems } from './grouping';
import { keptAt, label } from './item-places';
import { LOCKED_IN_CONTAINER, movableByLock } from './list-move';

export interface WidgetPlan {
  readonly dashboardPackage: DashboardPackage;
  readonly selection: ItemsForWidget;
  /** What will not be as it was on the screen, or may not. */
  readonly changes: readonly string[];
  readonly formulas: readonly FormulaAtRisk[];
}

/** For the items at `paths`, all in one container. Locked ones stay where they are. */
export function widgetPlan(
  dashboardPackage: DashboardPackage,
  shown: ShownItems,
  paths: readonly string[],
): WidgetPlan | { readonly refusal: string } {
  const { items, outlines, extents, screen } = shown;
  const moved = movableByLock(items, paths);
  if (moved.length === 0) return { refusal: LOCKED_IN_CONTAINER };
  const container = containerOf(moved[0] ?? SCREEN);
  const from = contentsMatrix(outlines, items, container);
  // Hidden items count: a formula may show them later.
  const reach = moved.reduce<Box | null>(
    (box, path) => unionBox(box, extents.get(path)?.all ?? null),
    null,
  );
  const box = reach === null ? null : wholePixels(reach);
  if (from === null || box === null || !(box.width > 0 && box.height > 0)) {
    return { refusal: 'These items are not drawn, so a widget of them would have no size.' };
  }
  if (Math.max(box.width, box.height) > MAX_DASHBOARD_SIZE) {
    return {
      refusal: `These items reach over more than ${String(MAX_DASHBOARD_SIZE)} pixels, the most a widget can have.`,
    };
  }

  const originals = moved.flatMap((path) => itemAtPath(items, path) ?? []);
  const placedAsBefore = originals.some((item) => setsPlace(item, ['Left', 'Top']));
  const to = multiply(from, placedAsBefore ? IDENTITY : translation(box.left, box.top));
  const kept = keptAt(shown, moved, to);
  const selection: ItemsForWidget = {
    screen,
    moved: moved.flatMap((path, i) => {
      const item = kept.items[i];
      return item === undefined ? [] : [{ path, item }];
    }),
    box,
    placedAsBefore,
  };
  const changes = [
    moved.length < paths.length ? LOCKED_IN_CONTAINER : null,
    ...repeatedLayersAround(items, container).map(
      (layer) =>
        `SimHub draws a widget only in the first copy of a layer. The other copies of “${label(layer)}” will lack these items. To keep them, turn the layer itself into a widget.`,
    ),
    lineUpNotice(items, container),
    ...kept.notices,
    ...passedOver(shown, container, moved),
    cutOff(originals),
  ].filter((change) => change !== null);
  return {
    dashboardPackage,
    selection,
    changes,
    formulas: formulasAtRisk(dashboardPackage, selection),
  };
}

/** The items between the chosen ones that end up behind some they were in front of. */
function passedOver(shown: ShownItems, container: string, moved: readonly string[]): string[] {
  const holder = container === SCREEN ? undefined : itemAtPath(shown.items, container);
  const siblings = holder === undefined ? shown.items : childItems(holder);
  const pathOf = (index: number) =>
    container === SCREEN ? String(index) : `${container}.${String(index)}`;
  const chosen = new Set(moved);
  const last = siblings.findLastIndex((_, i) => chosen.has(pathOf(i)));
  return siblings.flatMap((item, i) => {
    if (i > last || chosen.has(pathOf(i))) return [];
    const meets = siblings.some((other, below) => {
      if (below >= i || !chosen.has(pathOf(below))) return false;
      return (
        setsPlace(item, PLACE_KEYS) ||
        setsPlace(other, PLACE_KEYS) ||
        overlap(shown.extents.get(pathOf(i))?.all, shown.extents.get(pathOf(below))?.all)
      );
    });
    return meets ? [`“${label(item)}” is between these items and will be behind all of them.`] : [];
  });
}

function overlap(a: Box | null | undefined, b: Box | null | undefined): boolean {
  return (
    a != null &&
    b != null &&
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height
  );
}

const PLACE_KEYS = [
  'Left',
  'Top',
  'Width',
  'Height',
  'Rotation',
  'SkewAngleX',
  'SkewAngleY',
  'BlurRadius',
  'AutoSizeScale',
  'Repetitions',
  'RepeatLeftOffset',
  'RepeatTopOffset',
];

/** Whether a formula sets one of the keys of the item or, for a layer, of what is in it. */
function setsPlace(item: Item, keys: readonly string[]): boolean {
  const bindings: unknown = item.props['Bindings'];
  const own =
    typeof bindings === 'object' &&
    bindings !== null &&
    keys.some((key) => Object.hasOwn(bindings, key));
  return own || (item.kind === 'Layer' && childItems(item).some((child) => setsPlace(child, keys)));
}

function cutOff(items: readonly Item[]): string | null {
  const names = items
    .filter((item) => setsPlace(item, PLACE_KEYS))
    .map((item) => `“${label(item)}”`);
  return names.length === 0
    ? null
    : `Formulas place or size ${names.join(', ')}. What they put outside the area these items take now is cut off.`;
}
