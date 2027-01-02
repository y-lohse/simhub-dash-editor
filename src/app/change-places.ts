// Putting items into another container, screen or file, and resizing them as the handles do.
import type { Edited, Fields, Refusal } from '../model/change-data';
import { childItems, containerOf, isContainer, itemAtPath, SCREEN } from '../model/containers';
import type { DashboardPackage } from '../model/dashboard';
import { isInside } from '../model/edit-structure';
import { itemFormula } from '../model/item-formulas';
import { isLocked } from '../model/item-lock';
import { whyNotMovable, writtenItems as itemsIn } from '../model/move-items';
import {
  changesFreeOnly,
  planResize,
  resize,
  resizedFrame,
  resizeItems,
  whyNotResizable,
  type Handle,
  type ResizePlan,
} from '../model/resize-items';
import { findShownItem, locateScreen } from '../model/show-dashboard';
import { pasted } from './clipboard';
import { drawnItem } from './drawn-items';
import { movableByLock, movedInList } from './list-move';
import { lockRefusal } from './lock-refusal';
import { blockedSentence } from './position-hint';
import { sameScreen, type ScreenRef } from './shown-screen';
import { writtenItems, type WrittenItems } from './written-items';

/** `moveItems` and `copyItems`: `paths` are all in one container, in file order. */
export function placeElsewhere(
  pkg: DashboardPackage,
  source: WrittenItems,
  paths: readonly string[],
  data: Fields,
): Edited | Refusal {
  const destination = findDestination(pkg, source, data);
  if ('error' in destination) return destination;
  const { shown, container } = destination;
  const inPlace =
    sameScreen(source.screen, shown.screen) && container === containerOf(paths[0] ?? SCREEN);
  const copies = data.op === 'copyItems';
  if (!inPlace || copies) {
    if (container !== SCREEN && isLocked(shown.items, container))
      return { error: lockRefusal(shown.items, [container], lockedOn(pkg, shown.screen)) };
  }
  if (copies) {
    const result = pasted(pkg, { ...source, paths }, shown, container);
    return 'refusal' in result
      ? { error: result.refusal }
      : { ...result, warnings: result.notice ? [result.notice] : [] };
  }
  if (!inPlace) {
    const movable = movableByLock(source.items, paths);
    const held = paths.filter((path) => !movable.includes(path));
    if (held.length)
      return { error: lockRefusal(source.items, held, lockedOn(pkg, source.screen)) };
  }
  if (
    sameScreen(source.screen, shown.screen) &&
    container !== SCREEN &&
    paths.some((path) => isInside(container, path))
  )
    return { error: 'An item cannot be moved into itself.' };
  const holder = container === SCREEN ? undefined : itemAtPath(shown.items, container);
  const siblings = holder ? childItems(holder) : shown.items;
  // `to` counts the items that stay, as for screens; the editor's place counts all there are.
  const staying = siblings
    .map((_, index) => index)
    .filter((index) => !inPlace || !paths.includes(childOf(container, index)));
  const { to = staying.length } = data;
  if (typeof to !== 'number' || !Number.isInteger(to) || to < 0 || to > staying.length)
    return { error: `to: expected an index from 0 to ${String(staying.length)}.` };
  const index = staying[to] ?? siblings.length;
  const result = movedInList(pkg, source, paths, shown, { ...shown.screen, container, index });
  return 'refusal' in result
    ? { error: result.refusal }
    : {
        dashboardPackage: result.dashboardPackage,
        warnings: result.notice ? [result.notice] : [],
      };
}

const childOf = (container: string, index: number) =>
  container === SCREEN ? String(index) : `${container}.${String(index)}`;

/** What `lockRefusal` needs to say where the lock is. */
export function lockedOn(pkg: DashboardPackage, { fileName, screenIndex }: ScreenRef) {
  return { widget: fileName === pkg.main.fileName ? null : fileName, screenIndex };
}

function findDestination(
  pkg: DashboardPackage,
  source: WrittenItems,
  { toWidget, toScreen, container }: Fields,
): { shown: WrittenItems; container: string } | Refusal {
  const fileName =
    toWidget === undefined
      ? source.screen.fileName
      : toWidget === null
        ? pkg.main.fileName
        : toWidget;
  const file = [pkg.main, ...pkg.widgets].find((each) => each.fileName === fileName);
  if (!file || toWidget === pkg.main.fileName)
    return {
      error: `No widget ${JSON.stringify(toWidget)}. Use a file name including .djson, or null for the dashboard's own file.`,
    };
  let index: number | Refusal = fileName === source.screen.fileName ? source.screen.screenIndex : 0;
  if (toScreen !== undefined) index = locateScreen(file.dashboard.Screens ?? [], toScreen);
  if (typeof index !== 'number') return index;
  const shown =
    fileName === source.screen.fileName && index === source.screen.screenIndex
      ? source
      : writtenItems(pkg, file, index);
  if ('error' in shown) return shown;
  if (container === undefined) return { shown, container: SCREEN };
  if (typeof container !== 'string') return { error: 'container: expected an item name or path.' };
  const found = findShownItem(file.dashboard.Screens?.[index] ?? {}, container);
  if ('error' in found) return found;
  return isContainer(found.item)
    ? { shown, container: found.path }
    : { error: `${found.path} is not a container.` };
}

const HANDLE_NAMES = {
  'top left': { x: -1, y: -1 },
  top: { x: 0, y: -1 },
  'top right': { x: 1, y: -1 },
  right: { x: 1, y: 0 },
  'bottom right': { x: 1, y: 1 },
  bottom: { x: 0, y: 1 },
  'bottom left': { x: -1, y: 1 },
  left: { x: -1, y: 0 },
} satisfies Record<string, Handle>;

function handleNamed(name: unknown): Handle | null {
  const found = Object.entries(HANDLE_NAMES).find(([each]) => each === name);
  return found?.[1] ?? null;
}

const isSize = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 1;

/** Makes the box around the items `width` by `height`, by one of its handles. */
export function resizeTo(
  pkg: DashboardPackage,
  shown: WrittenItems,
  paths: readonly string[],
  data: Fields,
): Edited | Refusal {
  const {
    width,
    height,
    handle: name = 'bottom right',
    keepRatio = false,
    fromCentre = false,
  } = data;
  const handle = handleNamed(name);
  if (!handle) return { error: `handle: expected ${Object.keys(HANDLE_NAMES).join(', ')}.` };
  if (typeof keepRatio !== 'boolean' || typeof fromCentre !== 'boolean')
    return { error: 'keepRatio and fromCentre: expected booleans.' };
  if (width === undefined && height === undefined)
    return { error: 'Give a width, a height or both.' };
  if ((width !== undefined && !isSize(width)) || (height !== undefined && !isSize(height)))
    return { error: 'width and height: expected numbers from 1.' };
  if ((width !== undefined && handle.x === 0) || (height !== undefined && handle.y === 0))
    return {
      error: `The ${String(name)} handle does not change the ${handle.x === 0 ? 'width' : 'height'}.`,
    };
  if (keepRatio && width !== undefined && height !== undefined)
    return { error: 'With keepRatio, give a width or a height.' };
  const { items } = shown;
  const drawing = { ...shown, guides: [] };
  const plan = planResize(items, paths, (path) => drawnItem(drawing, path), false);
  if (!plan) return { error: whyNot(pkg, shown, paths) };
  const { box } = plan.frame;
  const grow = fromCentre ? 2 : 1;
  const delta = {
    x: width === undefined ? 0 : (handle.x * (width - box.width)) / grow,
    y: height === undefined ? 0 : (handle.y * (height - box.height)) / grow,
  };
  const modifiers = { keepRatio, fromCentre };
  const result = resize(plan, handle, delta, modifiers);
  const { applied } = result;
  if (
    applied.keepRatio !== keepRatio ||
    applied.fromCentre !== fromCentre ||
    !changesFreeOnly(plan, handle, delta, modifiers)
  )
    return { error: whyNot(pkg, shown, paths) };
  const dashboardPackage = resizeItems(
    pkg,
    shown.screen.fileName,
    shown.screen.screenIndex,
    plan,
    result,
  );
  const now = resizedFrame(plan, result).box;
  const missed = [
    [width, now.width],
    [height, now.height],
  ].some(([wanted, got]) => wanted !== undefined && Math.abs(wanted - (got ?? wanted)) > 1);
  return {
    dashboardPackage,
    warnings: [
      ...(missed
        ? [
            `The items keep their proportions or angles, so the box is now ${String(Math.round(now.width))} × ${String(Math.round(now.height))}.`,
          ]
        : []),
      ...maskedByFormulas(shown, plan, result.items),
    ],
  };
}

/** A formula goes on setting the live value of what a resize writes. */
function maskedByFormulas(
  { items, screen }: WrittenItems,
  { targets }: ResizePlan,
  next: ReturnType<typeof resize>['items'],
): string[] {
  return targets.flatMap(({ path, box, scale }, index) => {
    const item = itemAtPath(items, path);
    const to = next[index];
    if (!item || !to) return [];
    const changed = [
      ['Left', box.left !== to.box.left],
      ['Top', box.top !== to.box.top],
      ['Width', box.width !== to.box.width],
      ['Height', box.height !== to.box.height],
      ['AutoSizeScale', scale !== to.scale],
    ] as const;
    return changed.flatMap(([key, is]) =>
      is && itemFormula(item, key) ? [formulaStays(screen, path, key)] : [],
    );
  });
}

export function formulaStays(
  { fileName, screenIndex }: ScreenRef,
  item: string,
  key: string,
): string {
  return `${fileName} › screen ${String(screenIndex)} › ${item} › ${key}: the formula still controls the live value. Set "formula": null to use the fixed value.`;
}

function whyNot(pkg: DashboardPackage, shown: WrittenItems, paths: readonly string[]): string {
  const { items } = shown;
  const written = itemsIn(items, paths);
  const held = written.filter(({ path }) => isLocked(items, path)).map(({ path }) => path);
  if (held.length) return lockRefusal(items, held, lockedOn(pkg, shown.screen));
  const reasons = written.flatMap(({ item, path }) =>
    [...whyNotResizable(items, path, false), ...whyNotMovable(items, path, false)].map((block) =>
      blockedSentence({ item, block }, false),
    ),
  );
  return reasons.length
    ? [...new Set(reasons)].join(' ')
    : 'These items cannot be resized: one is not drawn, or has no size.';
}
