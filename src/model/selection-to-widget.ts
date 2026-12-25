// Moving items into a new widget file, with an item that shows it in their place:
// docs/decisions/0034-turning-items-into-a-widget.md.
import { textPattern, ANY_TEXT } from '../formula/text-pattern';
import { childItems, childPath, containerOf, itemAtPath, SCREEN } from './containers';
import { inFileOrder, insertCopies, newGuid, shownWidgets, type Added } from './copy-items';
import {
  COPIED_IMAGE,
  type DashboardFile,
  type DashboardPackage,
  type Item,
  type JsonObject,
  type WidgetItem,
} from './dashboard';
import { updateFile } from './edit-dashboard';
import { imageInFile, itemsForFile } from './edit-images';
import { removeItems } from './edit-structure';
import { newDashboardVariable } from './edit-variables';
import { addWidget, widgetNameProblem } from './edit-widgets';
import type { Box } from './geometry';
import type { Rewritten } from './group-items';
import { readableVariables } from './input-finder';
import { withNewId } from './item-identity';
import { newGroupItem } from './new-containers';
import { newItem } from './new-items';
import { withPassedValue } from './received-values';
import {
  formulasForWidget,
  mayRepeat,
  type FormulaAtRisk,
  type FormulasForWidget,
} from './widget-formulas';

interface OnScreen {
  readonly fileName: string;
  readonly screenIndex: number;
}

/** Items on their way into a widget. */
export interface ItemsForWidget {
  readonly screen: OnScreen;
  /** All in one container, each as it is to be written in the widget. */
  readonly moved: readonly Rewritten[];
  /** In whole pixels, where the widget's item goes in the container. */
  readonly box: Box;
  /**
   * Whether the items are written with the places they have in their container, as formulas give
   * some of them, and not with places in `box`.
   */
  readonly placedAsBefore: boolean;
}

/** Why a widget made of items cannot be called `name`; null when it can. */
export function selectionWidgetNameProblem(
  dashboardPackage: DashboardPackage,
  name: string,
): string | null {
  const problem = widgetNameProblem(dashboardPackage, name, null);
  if (problem !== null) return problem;
  const fileName = `${name}.djson`.toLowerCase();
  const asked = [dashboardPackage.main, ...dashboardPackage.widgets].some((file) =>
    shownWidgets(itemsOf(file)).some((shown) => shown.toLowerCase() === fileName),
  );
  // They would show the new widget, and one of the items in it would make it contain itself.
  return asked ? `Items already ask for a missing widget called “${name}”.` : null;
}

/** The layers around what is in `container` that may repeat it, from the outermost. */
export function repeatedLayersAround(items: readonly Item[], container: string): Item[] {
  const around: Item[] = [];
  for (let path = container; path !== SCREEN; path = containerOf(path)) {
    const item = itemAtPath(items, path);
    if (item?.kind === 'Layer' && mayRepeat(item)) around.unshift(item);
  }
  return around;
}

/** The formulas that may give something else in the widget. */
export function formulasAtRisk(
  dashboardPackage: DashboardPackage,
  selection: ItemsForWidget,
): readonly FormulaAtRisk[] {
  return movedFormulas(dashboardPackage, selection).atRisk;
}

/**
 * The package with the items in a new widget called `name`, which must have passed
 * `selectionWidgetNameProblem`, and an item showing it where the frontmost of them was.
 */
export function selectionToWidget(
  dashboardPackage: DashboardPackage,
  selection: ItemsForWidget,
  name: string,
): Added {
  const { screen, moved, box, placedAsBefore } = selection;
  const { items, passed } = movedFormulas(dashboardPackage, selection);
  const fileName = `${name}.djson`;
  const { width, height } = box;
  const ids = { dashboardId: newGuid(), screenId: newGuid() };
  const added = addWidget(dashboardPackage, { name, width, height, ...ids });

  const carried = itemsForFile(added, screen.fileName, fileName, items);
  const { Images: written = [] } = fileNamed(carried.dashboardPackage, fileName).dashboard;
  const withImages = computedImages(dashboardPackage, screen.fileName, items)
    .filter((image) => !written.some(({ Name }) => Name === image))
    .reduce((current, image) => {
      const id = { fileName: screen.fileName, name: image };
      const copied = imageInFile(current, fileName, id);
      // Nothing in the widget writes its name, so export would take it for an unused copy.
      return updateFile(copied.dashboardPackage, fileName, (file) => kept(file, copied.name));
    }, carried.dashboardPackage);
  const contents = placedAsBefore ? [holder(box, carried.items)] : carried.items;
  const filled = updateFile(withImages, fileName, (file) => ({
    ...file,
    dashboard: {
      ...(passed.length === 0
        ? {}
        : {
            Variables: {
              DashboardVariables: passed.map((each) => newDashboardVariable(each.name, '')),
            },
          }),
      ...file.dashboard,
      BackgroundColor: CLEAR,
      Screens: (file.dashboard.Screens ?? []).map((each) => ({ ...each, Items: contents })),
    },
  }));

  const paths = inFileOrder(moved.map(({ path }) => path));
  const container = containerOf(paths[0] ?? SCREEN);
  const index = indexOf(paths.at(-1) ?? SCREEN) + 1;
  const placed = insertCopies(filled, { ...screen, container, index }, [
    widgetItem(name, fileName, box, passed),
  ]);
  return {
    dashboardPackage: removeItems(
      placed.dashboardPackage,
      screen.fileName,
      screen.screenIndex,
      paths,
    ),
    paths: [childPath(container, index - paths.length)],
  };
}

const CLEAR = '#00FFFFFF';

function widgetItem(
  name: string,
  fileName: string,
  box: Box,
  passed: FormulasForWidget['passed'],
): Item {
  const item = newItem('WidgetItem', name, box, false);
  if (item.kind !== 'WidgetItem') throw new Error('Invariant: a new widget item is one');
  return passed.reduce<WidgetItem>(
    (current, value) => withPassedValue(current, value.name, value.expression),
    {
      ...item,
      props: { ...item.props, FileName: fileName },
    },
  );
}

/** A group that gives its items the places they had: its corner is that of their old container. */
function holder({ left, top, width, height }: Box, items: Item[]): Item {
  const group = newGroupItem('Group', {
    left: -left,
    top: -top,
    width: Math.max(0, left + width),
    height: Math.max(0, top + height),
  });
  return withNewId({ ...group, props: { ...group.props, Childrens: items } });
}

function movedFormulas(
  dashboardPackage: DashboardPackage,
  { screen, moved }: ItemsForWidget,
): FormulasForWidget {
  const { fileName, screenIndex } = screen;
  const paths = inFileOrder(moved.map(({ path }) => path));
  const container = containerOf(paths[0] ?? SCREEN);
  const file = fileNamed(dashboardPackage, fileName);
  const onScreen = file.dashboard.Screens?.[screenIndex]?.Items ?? [];
  const holding = container === SCREEN ? undefined : itemAtPath(onScreen, container);
  const siblings = holding === undefined ? onScreen : childItems(holding);
  const [first, last] = [indexOf(paths[0] ?? SCREEN), indexOf(paths.at(-1) ?? SCREEN)];
  const chosen = new Set(paths.map(indexOf));
  const ordered = moved.toSorted((a, b) => indexOf(a.path) - indexOf(b.path));
  return formulasForWidget(
    ordered.map(({ item }) => item),
    {
      variables: readableVariables(dashboardPackage, fileName),
      repeatedLayers: repeatedLayersAround(onScreen, container).length,
      rest: fileNamed(removeItems(dashboardPackage, fileName, screenIndex, paths), fileName),
      between: siblings.filter((_, i) => i > first && i < last && !chosen.has(i)),
    },
  );
}

/** The images of the file that formulas of the items can name without writing the name out. */
function computedImages(
  dashboardPackage: DashboardPackage,
  fileName: string,
  items: readonly Item[],
): string[] {
  const { dashboard } = fileNamed(dashboardPackage, fileName);
  const images = (dashboard.Images ?? []).flatMap(({ Name }) => Name ?? []);
  if (images.length === 0) return [];
  const variables = dashboard.Variables?.DashboardVariables ?? [];
  // A widget's variables may be given by whoever shows it.
  const own = fileName === dashboardPackage.main.fileName;
  const ofVariable = (name: string, seen: ReadonlySet<string>): string => {
    const key = name.toLowerCase();
    const variable = variables.find((each) => each.VariableName?.toLowerCase() === key);
    const formula = variable?.ValueExpression;
    if (!own || seen.has(key) || formula === undefined || (formula.Interpreter ?? 0) !== 0) {
      return ANY_TEXT;
    }
    const inside = new Set([...seen, key]);
    return textPattern(formula.Expression ?? '', (next) => ofVariable(next, inside));
  };
  const patterns = imageFormulas(items).map(({ Expression, Interpreter = 0 }) =>
    typeof Expression === 'string' && Interpreter === 0
      ? textPattern(Expression, (name) => ofVariable(name, new Set()))
      : ANY_TEXT,
  );
  return images.filter((name) =>
    patterns.some((pattern) => new RegExp(`^(?:${pattern})$`, 'i').test(name)),
  );
}

/** The formulas that give an image, those in an unsupported item's JSON too. */
function imageFormulas(items: readonly Item[]): JsonObject[] {
  const found: JsonObject[] = [];
  const walk = (value: unknown): void => {
    if (!isObject(value)) {
      if (Array.isArray(value)) value.forEach(walk);
      return;
    }
    for (const [key, inner] of Object.entries(value)) {
      if (key !== 'Bindings' || !isObject(inner)) {
        walk(inner);
        continue;
      }
      for (const [property, binding] of Object.entries(inner)) {
        if (!/image/i.test(property) || !isObject(binding)) continue;
        // The model wraps a binding; an unsupported item's is raw JSON.
        const { Formula } = isObject(binding['props']) ? binding['props'] : binding;
        if (isObject(Formula)) found.push(Formula);
      }
    }
  };
  walk(items);
  return found;
}

/** The file with the image kept, whether or not something names it. */
function kept(file: DashboardFile, image: string): DashboardFile {
  const Images = file.dashboard.Images?.map((descriptor) => {
    if (descriptor.Name !== image) return descriptor;
    const own = { ...descriptor };
    delete own[COPIED_IMAGE];
    return own;
  });
  return { ...file, dashboard: { ...file.dashboard, ...(Images === undefined ? {} : { Images }) } };
}

function fileNamed({ main, widgets }: DashboardPackage, fileName: string): DashboardFile {
  const file = [main, ...widgets].find((each) => each.fileName === fileName);
  if (file === undefined) throw new Error(`There is no file ${fileName}`);
  return file;
}

function itemsOf({ dashboard }: DashboardFile): Item[] {
  return (dashboard.Screens ?? []).flatMap((screen) => screen.Items ?? []);
}

function indexOf(path: string): number {
  return Number(path.slice(path.lastIndexOf('.') + 1));
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
