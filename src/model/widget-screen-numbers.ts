// Widgets name the screen of their file by its number: docs/format/simhub-item-model.md, "Changing
// the screens".
import { childItems, isContainer, withChildItems } from './containers';
import type { DashboardFile, DashboardPackage, Item, JsonValue, Screen } from './dashboard';

/** How the screens of one file changed places. */
export interface ScreenMove {
  readonly fileName: string;
  /** The numbers of screens before and after. */
  readonly before: number;
  readonly after: number;
  /** Where the screen at `index` is now; for a removed one, the screen to show instead. */
  readonly moved: (index: number) => number;
}

/** A widget whose screen number comes from a formula, on the screen it is on after the change. */
export interface FormulaWidget {
  /** The item's `Name`; empty when it has none. */
  readonly name: string;
  readonly fileName: string;
  readonly screenIndex: number;
}

export interface Renumbered {
  readonly dashboardPackage: DashboardPackage;
  /** The widgets of the changed file that could not follow. */
  readonly byFormula: readonly FormulaWidget[];
}

/**
 * The package with the written `InitialScreenIndex` of every widget showing the changed file
 * following its screen.
 */
export function renumberWidgets(
  dashboardPackage: DashboardPackage,
  change: ScreenMove,
): Renumbered {
  const byFormula: FormulaWidget[] = [];
  // Whether a screen is now under another number, or gone.
  const shifted =
    change.after < change.before ||
    Array.from({ length: change.before }, (_, i) => i).some((i) => change.moved(i) !== i);
  const target = change.fileName.toLowerCase();

  /** The new `InitialScreenIndex` for a widget with these props; undefined to leave it. */
  const renumbered = (props: object, on: Omit<FormulaWidget, 'name'>): number | undefined => {
    const shows: unknown = Reflect.get(props, 'FileName');
    if (typeof shows !== 'string' || shows.toLowerCase() !== target || change.before === 0) return;
    const bindings: unknown = Reflect.get(props, 'Bindings');
    if (shifted && typeof bindings === 'object' && bindings !== null) {
      if ('InitialScreenIndex' in bindings) {
        const name: unknown = Reflect.get(props, 'Name');
        byFormula.push({ name: typeof name === 'string' ? name : '', ...on });
      }
    }
    const written: unknown = Reflect.get(props, 'InitialScreenIndex');
    const number = typeof written === 'number' ? written : 0;
    const shown = shownIndex(number, change.before);
    const next = change.moved(shown);
    // A number that names no screen is kept while it goes on showing the same one.
    const kept = number === next || (number !== shown && shownIndex(number, change.after) === next);
    return kept ? undefined : next;
  };

  const inItem = (item: Item, on: Omit<FormulaWidget, 'name'>): Item => {
    if (item.kind === 'Opaque') {
      const props = inRaw(item.props, on);
      return props === item.props || !isRecord(props) ? item : { ...item, props };
    }
    if (item.kind === 'WidgetItem') {
      const next = renumbered(item.props, on);
      return next === undefined
        ? item
        : { ...item, props: { ...item.props, InitialScreenIndex: next } };
    }
    if (!isContainer(item)) return item;
    const children = childItems(item);
    const updated = same(
      children,
      children.map((child) => inItem(child, on)),
    );
    return updated === children ? item : withChildItems(item, updated);
  };

  // What an item of an unknown type holds is raw JSON.
  const inRaw = (value: JsonValue, on: Omit<FormulaWidget, 'name'>): JsonValue => {
    if (!isRecord(value)) return value;
    const type = value['$type'];
    const next =
      typeof type === 'string' && type.includes('.WidgetItem,') ? renumbered(value, on) : undefined;
    const children = value['Childrens'];
    const updated = Array.isArray(children)
      ? same(
          children,
          children.map((child) => inRaw(child, on)),
        )
      : children;
    if (next === undefined && updated === children) return value;
    return {
      ...value,
      ...(updated === undefined ? {} : { Childrens: updated }),
      ...(next === undefined ? {} : { InitialScreenIndex: next }),
    };
  };

  const inScreen = (screen: Screen, fileName: string, screenIndex: number): Screen => {
    const items = screen.Items;
    if (items === undefined) return screen;
    const updated = same(
      items,
      items.map((item) => inItem(item, { fileName, screenIndex })),
    );
    return updated === items ? screen : { ...screen, Items: updated };
  };

  const inFile = (file: DashboardFile): DashboardFile => {
    const screens = file.dashboard.Screens;
    if (screens === undefined) return file;
    const updated = same(
      screens,
      screens.map((screen, index) => inScreen(screen, file.fileName, index)),
    );
    return updated === screens
      ? file
      : { ...file, dashboard: { ...file.dashboard, Screens: updated } };
  };

  const { main, widgets } = dashboardPackage;
  const nextMain = inFile(main);
  const nextWidgets = same(widgets, widgets.map(inFile));
  return {
    dashboardPackage:
      nextMain === main && nextWidgets === widgets
        ? dashboardPackage
        : { ...dashboardPackage, main: nextMain, widgets: nextWidgets },
    byFormula,
  };
}

/** The screen a number shows: the nearest one when it names none. */
function shownIndex(number: number, screens: number): number {
  return Number.isFinite(number) ? Math.min(Math.max(Math.trunc(number), 0), screens - 1) : 0;
}

/** `list` itself when nothing in it was replaced. */
function same<T>(list: T[], updated: T[]): T[] {
  return updated.every((entry, i) => entry === list[i]) ? list : updated;
}

function isRecord(value: JsonValue): value is Record<string, JsonValue> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
