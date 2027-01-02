import type { Fields, Edited, Refusal } from '../model/change-data';
import { containerOf, isContainer, SCREEN } from '../model/containers';
import { deleteItems, duplicateItems, inFileOrder, splitByLock } from '../model/copy-items';
import type { DashboardPackage, DashboardFile, Screen } from '../model/dashboard';
import { renameItem } from '../model/edit-dashboard';
import { offeredFonts } from '../model/edit-fonts';
import { bytesOf } from '../model/edit-images';
import type { Size } from '../model/geometry';
import type { LoadedImage } from '../renderer/images';
import { fontInfo } from '../model/font-info';
import { readImageFile } from '../model/image-file';
import { itemFormula } from '../model/item-formulas';
import { isLocked } from '../model/item-lock';
import { planMove } from '../model/move-items';
import { NEW_ITEMS, placeNewItem, type NewItemKind } from '../model/new-items';
import { isOrder, orderItems } from '../model/order-items';
import { selectionToWidget, selectionWidgetNameProblem } from '../model/selection-to-widget';
import { findShownItem } from '../model/show-dashboard';
import { outlinesAndExtents, type OutlineAssets } from '../renderer/item-outlines';
import { baseSize } from '../renderer/item-placement';
import { arrange, withShifts } from './align-items';
import { changeSetting } from './change-setting';
import { grouped, ungrouped, ungroupRefusal, whyNotUngroupable, type ShownItems } from './grouping';
import { LOCKED_IN_CONTAINER, movableByLock } from './list-move';
import { blockedSentence } from './position-hint';
import type { ScreenRef } from './shown-screen';
import { widgetPlan } from './widget-plan';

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
      if ('value' in change && typeof key === 'string' && itemFormula(found.item, key)) {
        warnings.push(
          `${file.fileName} › screen ${String(screenIndex)} › ${String(data.item)} › ${key}: the formula still controls the live value. Set "formula": null to use the fixed value.`,
        );
      }
      return { ...result, warnings };
    };
    if (op === 'move') {
      const { blocked } = planMove(items, [found.path], false);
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
  if (new Set([...selected].map(containerOf)).size > 1)
    return { error: 'Select items in the same container.' };
  const paths = inFileOrder([...selected]);
  switch (op) {
    case 'duplicateItems':
      return duplicateItems(pkg, on, paths);
    case 'deleteItems':
      return splitByLock(items, paths).locked.length
        ? { error: 'Locked items and containers holding them cannot be deleted.' }
        : { dashboardPackage: deleteItems(pkg, on, paths) };
    case 'order':
      return isOrder(order)
        ? { dashboardPackage: orderItems(pkg, on, paths, order) }
        : { error: 'Expected order: front, forward, backward or back.' };
  }
  const base = baseSize(file.dashboard);
  if (!base) return { error: 'The dashboard has no usable base size.' };
  const shown = {
    screen: on,
    items,
    base,
    current: true,
    ...outlinesAndExtents(base, screen, assets(pkg, file)),
  };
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
    return 'refusal' in result
      ? { error: result.refusal }
      : { dashboardPackage: withShifts(pkg, on, arranging, result.moves) };
  }
  if (kind !== undefined && kind !== 'GroupItem' && kind !== 'Layer')
    return { error: 'Group as GroupItem or Layer.' };
  if (op === 'ungroup' && paths.some((path) => whyNotUngroupable(items, path) !== null))
    return { error: ungroupRefusal(items, paths) ?? 'Select groups or layers to ungroup.' };
  if (movableByLock(items, paths).length !== paths.length) return { error: LOCKED_IN_CONTAINER };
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
      return { error: `Container ${found.path} is locked.` };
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

function assets(pkg: DashboardPackage, file: DashboardFile): OutlineAssets {
  const images = new Map<string, LoadedImage<Size>>();
  for (const descriptor of file.dashboard.Images ?? []) {
    const { Name, Extension, Width, Height } = descriptor;
    if (Name === undefined || Extension === undefined) continue;
    const bytes = bytesOf(file, descriptor);
    if (!bytes) continue;
    if (Width !== undefined && Height !== undefined) {
      const size = { width: Width, height: Height };
      images.set(Name, { size, bitmap: size });
    } else {
      const read = readImageFile(bytes);
      if (read.ok) images.set(Name, { size: null, bitmap: read.image.pixels ?? read.image.size });
    }
  }
  return {
    images,
    widgets: new Map(
      pkg.widgets.map((widget) => [
        widget.fileName.toLowerCase(),
        { dashboard: widget.dashboard, images: new Map() },
      ]),
    ),
    widgetScreens: new Map(),
    layerCopies: new Map(),
  };
}
