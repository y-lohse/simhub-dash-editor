// Grouping items, putting them in a layer and ungrouping, without moving anything on screen:
// docs/decisions/0019-grouping-items.md.
import { parseColor } from '../model/color';
import { splitByLock, type Added } from '../model/copy-items';
import { childItems, containerOf, isGroup, itemAtPath, SCREEN } from '../model/containers';
import type { DashboardPackage, Item } from '../model/dashboard';
import {
  BORDER_STYLE_DEFAULTS,
  DRAWABLE_ITEM_DEFAULTS,
  effective,
  ITEM_DEFAULTS,
  LAYER_DEFAULTS,
} from '../model/defaults';
import type { Box, Size } from '../model/geometry';
import { unwrapItems, wholePixels, wrapItems } from '../model/group-items';
import { positionsSetByLayout } from '../model/group-layout';
import { newGroupItem, newLayer } from '../model/new-containers';
import { insideRoundedBox } from '../renderer/border-geometry';
import { boxCorners, IDENTITY, multiply, translation, unionBox } from '../renderer/geometry';
import { itemShape } from '../renderer/item-box';
import type { Extent } from '../renderer/item-outlines';
import { contentsMatrix } from '../renderer/kept-places';
import { joined, keptAt, label, type DrawnItems } from './item-places';
import { LOCKED_IN_CONTAINER, movableByLock } from './list-move';

/** The shown screen's items, with where they are drawn and how far they reach. */
export interface ShownItems extends DrawnItems {
  /** `outlinesAndExtents` of the screen. */
  readonly extents: ReadonlyMap<string, Extent>;
  /** The size of the screen. */
  readonly base: Size;
  /** Whether the outlines are of these items: a frame follows an edit, and fonts load first. */
  readonly current: boolean;
}

export type ContainerKind = 'GroupItem' | 'Layer';

/** What tells the two apart, shown on hover. */
export const CONTAINER_DESCRIPTIONS = {
  group: 'A group is a box that can line up its items; unlike a layer, it cannot repeat them.',
  layer: 'A layer is a folder that can repeat its items; unlike a group, it has no box.',
} as const;

/** The size of a group made with nothing in it. */
const EMPTY_GROUP: Size = { width: 200, height: 100 };

export interface Regrouped {
  /** Null when nothing changes. */
  readonly added: Added | null;
  /** What is not as it was; null when all is. */
  readonly notice: string | null;
}

/**
 * The items at `paths`, all in one container, in a new group or layer; with none, an empty one on
 * the screen. Locked items stay behind.
 */
export function grouped(
  dashboardPackage: DashboardPackage,
  kind: ContainerKind,
  shown: ShownItems,
  paths: readonly string[],
): Regrouped {
  const moved = movableByLock(shown.items, paths);
  const locked = moved.length < paths.length ? LOCKED_IN_CONTAINER : null;
  if (paths.length > 0 && moved.length === 0) return { added: null, notice: locked };

  const parent = containerOf(moved[0] ?? SCREEN);
  const from = contentsMatrix(shown.outlines, shown.items, parent);
  const reach = moved.reduce<Box | null>((box, path) => {
    const extent = shown.extents.get(path);
    return unionBox(box, unionBox(extent?.visible ?? null, extent?.all ?? null));
  }, null);
  const box =
    reach !== null
      ? wholePixels(reach)
      : // With nothing to surround, in the middle of the screen; items that are not drawn stay.
        paths.length === 0
        ? {
            left: Math.round((shown.base.width - EMPTY_GROUP.width) / 2),
            top: Math.round((shown.base.height - EMPTY_GROUP.height) / 2),
            ...EMPTY_GROUP,
          }
        : { left: 0, top: 0, ...EMPTY_GROUP };

  const offset = kind === 'GroupItem' ? translation(box.left, box.top) : IDENTITY;
  const kept =
    from === null || moved.length === 0 ? null : keptAt(shown, moved, multiply(from, offset));
  const wrapped = moved.flatMap((path, i) => {
    const item = kept?.items[i] ?? itemAtPath(shown.items, path);
    return item === undefined ? [] : [{ path, item }];
  });
  const container = kind === 'Layer' ? newLayer('Layer') : newGroupItem('Group', box);
  const notDrawn =
    from === null ? 'The group is not drawn, so what was grouped may not be where it was.' : null;
  return {
    added: wrapItems(dashboardPackage, shown.screen, parent, wrapped, container),
    notice: joined([
      locked,
      notDrawn,
      moved.length === 0 ? null : lineUpNotice(shown.items, parent),
      ...(kept?.notices ?? []),
    ]),
  };
}

/** Why the item at `path` cannot be ungrouped; null for a group or layer that can. */
export function whyNotUngroupable(
  items: readonly Item[],
  path: string,
): 'button' | 'unsupported' | 'locked' | 'item' | null {
  const item = itemAtPath(items, path);
  if (item?.kind === 'ButtonItem') return 'button';
  if (item?.kind === 'Opaque') return 'unsupported';
  if (item?.kind !== 'GroupItem' && item?.kind !== 'Layer') return 'item';
  return splitByLock(items, [path]).locked.length > 0 ? 'locked' : null;
}

const WHY_NOT = {
  button: 'Buttons cannot be ungrouped.',
  unsupported: 'Items of an unsupported type cannot be ungrouped.',
  locked: 'Locked groups and layers, and those holding a locked item, cannot be ungrouped.',
} as const;

/** What to say of those of `paths` that stay as they are; null when that goes without saying. */
export function ungroupRefusal(items: readonly Item[], paths: readonly string[]): string | null {
  const reasons = paths.map((path) => whyNotUngroupable(items, path));
  const said = new Set(reasons.flatMap((why) => (why === null || why === 'item' ? [] : [why])));
  return joined([...said].map((why) => WHY_NOT[why]));
}

/**
 * The groups and layers among `paths`, all in one container, replaced by what they hold. The other
 * items stay as they are.
 */
export function ungrouped(
  dashboardPackage: DashboardPackage,
  shown: ShownItems,
  paths: readonly string[],
): Regrouped {
  const refusal = ungroupRefusal(shown.items, paths);
  const chosen = paths.filter((path) => whyNotUngroupable(shown.items, path) === null);
  if (chosen.length === 0) return { added: null, notice: refusal };

  const parent = containerOf(chosen[0] ?? SCREEN);
  const to = contentsMatrix(shown.outlines, shown.items, parent);
  const notices: (string | null)[] = [refusal, lineUpNotice(shown.items, parent)];
  const containers = chosen.map((path) => {
    const container = itemAtPath(shown.items, path);
    if (container === undefined) throw new Error(`There is no item at ${path}`);
    const children = childItems(container).map((_, i) => `${path}.${String(i)}`);
    let contents = childItems(container);
    // A group that is not drawn gives no place to start from.
    if (to === null || contentsMatrix(shown.outlines, shown.items, path) === null) {
      notices.push('The group is not drawn, so what was ungrouped may not be where it was.');
    } else {
      const kept = keptAt(shown, children, to);
      contents = kept.items;
      notices.push(...kept.notices);
    }
    notices.push(lostNotice(shown, container, path));
    return { path, contents };
  });
  return {
    added: unwrapItems(dashboardPackage, shown.screen, containers),
    notice: joined(notices),
  };
}

export function lineUpNotice(items: readonly Item[], container: string): string | null {
  const holder = container === SCREEN ? undefined : itemAtPath(items, container);
  if (holder === undefined || !isGroup(holder)) return null;
  const { left, top } = positionsSetByLayout(holder.props);
  if (!left && !top) return null;
  const kind = holder.kind === 'ButtonItem' ? 'button' : 'group';
  return `The ${kind} “${label(holder)}” lines up its items, so they may not be where they were.`;
}

/** What goes away with the container and changes what is seen. */
function lostNotice(shown: ShownItems, container: Item, path: string): string | null {
  const lost = lostSettings(shown, container, path);
  return lost.length === 0
    ? null
    : `“${label(container)}” is gone, and with it its ${lost.join(', ')}: the screen may look different.`;
}

function lostSettings(shown: ShownItems, container: Item, path: string): string[] {
  if (container.kind !== 'Layer' && container.kind !== 'GroupItem') return [];
  const lost: string[] = [];
  const holds = childItems(container).length > 0;
  const { props } = container;
  if (holds) {
    const repetitions =
      container.kind === 'Layer' ? effective(container.props, LAYER_DEFAULTS, 'Repetitions') : 0;
    if (props.Visible === false || repetitions <= -1) lost.push('being hidden');
    if (effective(props, ITEM_DEFAULTS, 'Opacity') < 100) lost.push('opacity');
    if (props.BlinkEnabled === true) lost.push('blinking');
    if (repetitions > 0) lost.push('extra copies');
  }
  if (container.kind === 'GroupItem') {
    const background = effective(container.props, DRAWABLE_ITEM_DEFAULTS, 'BackgroundColor');
    if (isPainted(background)) lost.push('background');
    if (hasBorder(container.props.BorderStyle)) lost.push('border');
    if (cutsOff(shown, container, path)) lost.push('cutting off of what stuck out');
  }
  if (hasFormulas(props)) lost.push('formulas');
  return lost;
}

function isPainted(color: string): boolean {
  return (parseColor(color)?.a ?? 0) > 0;
}

function hasBorder(style: Extract<Item, { kind: 'GroupItem' }>['props']['BorderStyle']): boolean {
  if (style === undefined) return false;
  const widths = (['BorderLeft', 'BorderTop', 'BorderRight', 'BorderBottom'] as const).map((key) =>
    effective(style, BORDER_STYLE_DEFAULTS, key),
  );
  // Like SimHub, the editor draws no border when a width is negative.
  if (widths.some((width) => width < 0) || widths.every((width) => width === 0)) return false;
  return isPainted(effective(style, BORDER_STYLE_DEFAULTS, 'BorderColor'));
}

/** Whether something visible in the group reaches outside what the group shows of it. */
function cutsOff(
  shown: ShownItems,
  group: Extract<Item, { kind: 'GroupItem' }>,
  path: string,
): boolean {
  const outline = shown.outlines.find((each) => each.path === path && !each.copy);
  if (outline === undefined) return false;
  const { box } = outline;
  const { content, outer } = itemShape(box, group.props, label(group), []);
  const slack = 1e-6;
  return childItems(group).some((_, i) => {
    const reach = shown.extents.get(`${path}.${String(i)}`)?.visible;
    if (reach === undefined || reach === null) return false;
    return boxCorners(reach, translation(box.left, box.top)).some(
      ({ x, y }) =>
        x < content.left - slack ||
        x > content.left + content.width + slack ||
        y < content.top - slack ||
        y > content.top + content.height + slack ||
        (outer !== null && !insideRoundedBox(outer, { x, y })),
    );
  });
}

/** Whether the container or one of its settings' objects has a formula. */
function hasFormulas(props: object): boolean {
  return Object.entries(props).some(([key, value]: [string, unknown]) => {
    if (key === 'Childrens' || typeof value !== 'object' || value === null) return false;
    return key === 'Bindings' ? Object.keys(value).length > 0 : hasFormulas(value);
  });
}
