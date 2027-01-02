import type { Fields, Edited, Refusal } from '../model/change-data';
import { containerOf, isContainer, itemAtPath, SCREEN } from '../model/containers';
import { deleteItems, duplicateItems, inFileOrder, splitByLock } from '../model/copy-items';
import type { DashboardPackage, DashboardFile, Item, Screen } from '../model/dashboard';
import { renameItem } from '../model/edit-dashboard';
import { offeredFonts } from '../model/edit-fonts';
import { fontInfo } from '../model/font-info';
import { itemFormula } from '../model/item-formulas';
import { hasOwnLock, isLocked, setItemLocks } from '../model/item-lock';
import { planMove } from '../model/move-items';
import { NEW_ITEMS, placeNewItem, type NewItemKind } from '../model/new-items';
import { isOrder, orderItems } from '../model/order-items';
import { selectionToWidget, selectionWidgetNameProblem } from '../model/selection-to-widget';
import { findShownItem } from '../model/show-dashboard';
import { arrange, withShifts } from './align-items';
import { formulaStays, lockedOn, placeElsewhere, resizeTo } from './change-places';
import { changeSetting } from './change-setting';
import { grouped, ungrouped, ungroupRefusal, whyNotUngroupable, type ShownItems } from './grouping';
import { movableByLock } from './list-move';
import { lockRefusal } from './lock-refusal';
import { blockedSentence } from './position-hint';
import type { ScreenRef } from './shown-screen';
import { widgetPlan } from './widget-plan';
import { writtenItems } from './written-items';

function locate(screen: Screen, selector: unknown) {
  return typeof selector === 'string'
    ? findShownItem(screen, selector)
    : { error: 'Expected an item name or path string.' };
}

export function changeItems(
  pkg: DashboardPackage,
  file: DashboardFile,
  screenIndex: number,
  data: Fields,
  allowErrors: boolean,
): Edited | Refusal {
  const screen = file.dashboard.Screens?.[screenIndex];
  if (!screen) return { error: 'No such screen.' };
  const on = { fileName: file.fileName, screenIndex };
  const { op, kind, name, order } = data;
  const items = screen.Items ?? [];
  const held = (paths: readonly string[]): Refusal => ({
    error: lockRefusal(items, paths, lockedOn(pkg, on)),
  });
  if (op === 'set' || op === 'renameItem' || op === 'move') {
    const found = locate(screen, data.item);
    if ('error' in found) return found;
    if (op === 'renameItem')
      return typeof name === 'string'
        ? { dashboardPackage: renameItem(pkg, file.fileName, screenIndex, found.path, name) }
        : { error: 'Expected an item name.' };
    const target = { item: found.item, location: { ...on, path: found.path } };
    const warnings: string[] = [];
    const set = (current: DashboardPackage, change: Fields) => {
      const result = changeSetting(current, target, change, allowErrors);
      if ('error' in result) return result;
      const key = change.setting;
      if ('value' in change && typeof key === 'string' && itemFormula(found.item, key))
        warnings.push(formulaStays(on, String(data.item), key));
      return { ...result, warnings };
    };
    if (op === 'move') {
      const { blocked } = planMove(items, [found.path], false);
      const locked = blocked.filter(({ block }) => block.cause === 'lock');
      if (locked.length) return held(locked.map(({ path }) => path));
      if (blocked[0]) return { error: blockedSentence(blocked[0], false) };
      const horizontal = set(pkg, { setting: 'Left', value: data.left });
      if ('error' in horizontal) return horizontal;
      return set(horizontal.dashboardPackage, { setting: 'Top', value: data.top });
    }
    return set(pkg, data);
  }
  const empty = op === 'addItem';
  if (empty && kind !== 'GroupItem' && kind !== 'Layer') return place(pkg, screen, on, data);
  if (empty && ['container', 'left', 'top', 'width', 'height'].some((key) => key in data))
    return { error: 'An empty group or layer is added on the screen. Set its box afterwards.' };
  const selectors = empty ? [] : data.items;
  if (!Array.isArray(selectors) || (!empty && !selectors.length))
    return { error: 'Give items as a non-empty array of names or paths.' };
  const selected = new Set<string>();
  for (const selector of selectors) {
    const found = locate(screen, selector);
    if ('error' in found) return found;
    if (selected.has(found.path)) return { error: `Repeated item at ${found.path}.` };
    selected.add(found.path);
  }
  if (op === 'lock' || op === 'unlock')
    return {
      dashboardPackage: setItemLocks(pkg, file.fileName, screenIndex, [...selected], op === 'lock'),
      warnings: op === 'unlock' ? stillLocked(items, selected) : [],
    };
  if (new Set([...selected].map(containerOf)).size > 1)
    return { error: 'Select items in the same container.' };
  const paths = inFileOrder([...selected]);
  switch (op) {
    case 'duplicateItems':
      return duplicateItems(pkg, on, paths);
    case 'deleteItems': {
      const { locked } = splitByLock(items, paths);
      return locked.length ? held(locked) : { dashboardPackage: deleteItems(pkg, on, paths) };
    }
    case 'order':
      return isOrder(order)
        ? { dashboardPackage: orderItems(pkg, on, paths, order) }
        : { error: 'Expected order: front, forward, backward or back.' };
  }
  const shown = writtenItems(pkg, file, screenIndex);
  if ('error' in shown) return shown;
  if (op === 'moveItems' || op === 'copyItems') return placeElsewhere(pkg, shown, paths, data);
  if (op === 'resize') return resizeTo(pkg, shown, paths, data);
  if (op === 'align' || op === 'distribute') {
    const choices =
      op === 'align'
        ? (['left', 'centre', 'right', 'top', 'middle', 'bottom'] as const)
        : (['horizontally', 'vertically'] as const);
    const by = choices.find(
      (choice) => choice === (op === 'align' ? data.alignment : data.direction),
    );
    if (!by)
      return {
        error:
          op === 'align'
            ? 'Expected alignment: left, centre, right, top, middle or bottom.'
            : 'Expected direction: horizontally or vertically.',
      };
    const arranging = { ...shown, paths, drawn: items, live: false };
    const result = arrange(arranging, by);
    if ('moves' in result)
      return { dashboardPackage: withShifts(pkg, on, arranging, result.moves) };
    return result.locked.length ? held(result.locked) : { error: result.refusal };
  }
  if (kind !== undefined && kind !== 'GroupItem' && kind !== 'Layer')
    return { error: 'Group as GroupItem or Layer.' };
  if (op === 'ungroup') {
    const locked = paths.filter((path) => whyNotUngroupable(items, path) === 'locked');
    if (locked.length) return held(locked);
    if (paths.some((path) => whyNotUngroupable(items, path) !== null))
      return { error: ungroupRefusal(items, paths) ?? 'Select groups or layers to ungroup.' };
  }
  const movable = movableByLock(items, paths);
  if (movable.length !== paths.length) return held(paths.filter((path) => !movable.includes(path)));
  if (op === 'itemsToWidget') return toWidget(pkg, shown, paths, name);
  const { added, notice } =
    op === 'ungroup'
      ? ungrouped(pkg, shown, paths)
      : grouped(pkg, kind ?? 'GroupItem', shown, paths);
  if (!added) return { error: notice ?? 'Cannot group these items.' };
  const [path] = added.paths;
  return {
    dashboardPackage:
      typeof name === 'string' && path
        ? renameItem(added.dashboardPackage, file.fileName, screenIndex, path, name)
        : added.dashboardPackage,
    warnings: notice ? [notice] : [],
  };
}

/** Says which of the items just unlocked the lock of a container still holds. */
function stillLocked(items: readonly Item[], opened: ReadonlySet<string>): string[] {
  const stays = (path: string): boolean => {
    if (path === SCREEN) return false;
    const item = itemAtPath(items, path);
    const own = item !== undefined && hasOwnLock(item) && !opened.has(path);
    return own || stays(containerOf(path));
  };
  const held = [...opened].filter(stays);
  return held.length
    ? [`Still held by the lock of a container: ${held.join(', ')}. Unlock that one too.`]
    : [];
}

function toWidget(
  pkg: DashboardPackage,
  shown: ShownItems,
  paths: readonly string[],
  name: unknown,
): Edited | Refusal {
  if (typeof name !== 'string') return { error: 'Give the new widget a name, without .djson.' };
  const error = selectionWidgetNameProblem(pkg, name);
  if (error) return { error };
  const plan = widgetPlan(pkg, shown, paths);
  if ('refusal' in plan) return { error: plan.refusal };
  const { dashboardPackage } = selectionToWidget(pkg, plan.selection, name);
  const formulas = plan.formulas.map(
    ({ place, reason }) =>
      `This formula stays as it is, and may give something else in the widget: ${place}: ${reason}.`,
  );
  return { dashboardPackage, warnings: [...plan.changes, ...formulas] };
}

function newKind(value: unknown): value is NewItemKind {
  return typeof value === 'string' && Object.hasOwn(NEW_ITEMS, value);
}

function place(
  pkg: DashboardPackage,
  screen: Screen,
  on: ScreenRef,
  data: Fields,
): Edited | Refusal {
  const { kind, name } = data;
  if (!newKind(kind))
    return {
      error: `Expected item kind: ${Object.keys(NEW_ITEMS).join(', ')}, GroupItem or Layer.`,
    };
  let container = SCREEN;
  if (data.container !== undefined) {
    const found = locate(screen, data.container);
    if ('error' in found) return found;
    if (!isContainer(found.item)) return { error: `${found.path} is not a container.` };
    if (isLocked(screen.Items ?? [], found.path))
      return { error: lockRefusal(screen.Items ?? [], [found.path], lockedOn(pkg, on)) };
    container = found.path;
  }
  const {
    left = 0,
    top = 0,
    width = NEW_ITEMS[kind].size.width,
    height = NEW_ITEMS[kind].size.height,
  } = data;
  if (
    typeof left !== 'number' ||
    typeof top !== 'number' ||
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    ![left, top, width, height].every(Number.isFinite) ||
    width < 0 ||
    height < 0
  )
    return { error: 'Expected finite left, top, width and height, with non-negative sizes.' };
  const fonts =
    kind === 'TextItem'
      ? offeredFonts(pkg.fonts.filter((font) => fontInfo(font.bytes) !== null))
      : [];
  const added = placeNewItem(
    pkg,
    { ...on, container },
    kind,
    { left, top, width, height },
    'width' in data || 'height' in data,
    fonts,
  );
  return typeof name === 'string'
    ? {
        dashboardPackage: renameItem(
          added.dashboardPackage,
          on.fileName,
          on.screenIndex,
          added.path,
          name,
        ),
      }
    : added;
}
