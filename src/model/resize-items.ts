// What resizing items writes, and what keeps it from doing so: docs/decisions/0011-resizing-items.md.
import { containerOf, isGroup, itemAtPath, SCREEN, type Group } from './containers';
import type { DashboardPackage, Item } from './dashboard';
import { effective, IMAGE_ITEM_DEFAULTS } from './defaults';
import { updateItem } from './edit-dashboard';
import type { Box, Size } from './geometry';
import { sizesSetByLayout, sizesThatShiftChild } from './group-layout';
import { isSizedByImage, withoutDefaultScale } from './image-size';
import { isLocked } from './item-lock';
import { withSetting } from './item-settings';
import { hasFormula, whyNotMovable, writtenItems, writtenPosition } from './move-items';
import { whyNotWritable } from './unsupported-item';

type Key = 'Left' | 'Top' | 'Width' | 'Height' | 'AutoSizeScale';
type SizeKey = 'Width' | 'Height' | 'AutoSizeScale';

/**
 * A handle of a box: -1 is its left or top side, 1 its right or bottom one, 0 the middle of the
 * other two.
 */
export interface Handle {
  readonly x: -1 | 0 | 1;
  readonly y: -1 | 0 | 1;
}

export const HANDLES: readonly Handle[] = [
  { x: -1, y: -1 },
  { x: 0, y: -1 },
  { x: 1, y: -1 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: 0 },
];

/** One reason why resizing cannot change some sizes of an item, leaving its position aside. */
export type SizeBlock =
  | { readonly cause: 'formula'; readonly keys: readonly SizeKey[] }
  | {
      readonly cause: 'group';
      readonly keys: readonly SizeKey[];
      readonly group: Group;
      /** The group stretches the item, or places it by its size. */
      readonly how: 'stretches' | 'aligns';
    }
  | { readonly cause: 'widget' }
  /** An item of an unknown type without a readable position, or without these sizes. */
  | { readonly cause: 'position' | 'size'; readonly keys: readonly SizeKey[] };

/** Where an item is drawn, as the renderer says. */
export interface DrawnItem {
  /** In the coordinates of the selected items' container, before the item's own rotation. */
  readonly box: Box;
  /** Its turn within that container, in degrees clockwise. */
  readonly rotation: number;
  /** False for an image whose size is unknown, as it is not loaded. */
  readonly imageKnown: boolean;
}

/** An item a resize writes. */
export interface Target extends DrawnItem {
  readonly path: string;
  /** Whether it is an image with automatic size, which keeps its proportions. */
  readonly image: boolean;
  /** `AutoSizeScale` of such an image when the resize started. */
  readonly scale: number;
  readonly free: ReadonlySet<Key>;
}

export interface ResizePlan {
  /** At least one. */
  readonly targets: readonly Target[];
  /**
   * What the handles are on: one item's box with its rotation, or else the upright box around all
   * targets.
   */
  readonly frame: { readonly box: Box; readonly rotation: number };
  /** Whether the frame is one item's own box. */
  readonly single: boolean;
}

export interface Modifiers {
  /** Shift. */
  readonly keepRatio: boolean;
  /** Alt or Option. */
  readonly fromCentre: boolean;
}

export interface Resize {
  /** The targets' new values, in their order. */
  readonly items: readonly { readonly box: Box; readonly scale: number }[];
  /** The frame's new size. */
  readonly size: Size;
  /** The modifiers that act: one that needs a blocked value does not. */
  readonly applied: Modifiers;
}

const NO_MODIFIERS: Modifiers = { keepRatio: false, fromCentre: false };
/** Below this, a computed value is the one the item has, give or take rounding errors. */
const SAME = 1e-6;

export function whyNotResizable(items: readonly Item[], path: string, live: boolean): SizeBlock[] {
  const item = itemAtPath(items, path);
  if (item === undefined) throw new Error('The resize names a place the screen does not have');
  if (item.kind === 'Layer') return [];
  if (item.kind === 'WidgetItem' && item.props.AutoSize === true) return [{ cause: 'widget' }];
  const image = isSizedByImage(item);
  const keys: SizeKey[] = image ? ['AutoSizeScale'] : ['Width', 'Height'];
  const blocks: SizeBlock[] = [];
  if (item.kind === 'Opaque') {
    if (writtenPosition(item) === null) return [{ cause: 'position', keys }];
    const missing = (['Width', 'Height'] as const).filter(
      (key) => whyNotWritable(item, key) !== null,
    );
    if (missing.length > 0) blocks.push({ cause: 'size', keys: missing });
  }
  const formulas = live ? keys.filter((key) => hasFormula(item, key)) : [];
  if (formulas.length > 0) blocks.push({ cause: 'formula', keys: formulas });
  const container = containerOf(path);
  const holder = container === SCREEN ? undefined : itemAtPath(items, container);
  if (holder !== undefined && isGroup(holder)) {
    const block = (how: 'stretches' | 'aligns', set: { width: boolean; height: boolean }) => {
      // A scale changes both sizes.
      const found = keys.filter((key) =>
        key === 'Width' ? set.width : key === 'Height' ? set.height : set.width || set.height,
      );
      if (found.length > 0) blocks.push({ cause: 'group', keys: found, group: holder, how });
    };
    // An automatic size is the image's, whatever box the layout gives it.
    if (!image) block('stretches', sizesSetByLayout(holder.props));
    block('aligns', sizesThatShiftChild(holder.props));
  }
  return blocks;
}

/**
 * What resizing the items at `paths` of a screen with `items` changes; null when it can change
 * nothing: something is locked or cannot be resized at all. `live` says whether formulas count.
 */
export function planResize(
  items: readonly Item[],
  paths: readonly string[],
  drawn: (path: string) => DrawnItem | undefined,
  live: boolean,
): ResizePlan | null {
  const targets: Target[] = [];
  for (const { item, path } of writtenItems(items, paths)) {
    const at = drawn(path);
    const blocks = whyNotResizable(items, path, live);
    if (item.kind === 'Layer' || isLocked(items, path) || at === undefined) return null;
    if (blocks.some(({ cause }) => cause === 'widget' || cause === 'position')) return null;
    const image = isSizedByImage(item);
    if (image && !at.imageKnown) return null;

    const free = new Set<Key>(['Left', 'Top', 'Width', 'Height', 'AutoSizeScale']);
    for (const block of whyNotMovable(items, path, live)) {
      for (const key of block.keys) free.delete(key);
    }
    for (const block of blocks) {
      if ('keys' in block) for (const key of block.keys) free.delete(key);
    }
    const scale =
      item.kind === 'ImageItem' || item.kind === 'ButtonItem'
        ? effective(item.props, IMAGE_ITEM_DEFAULTS, 'AutoSizeScale')
        : 1;
    targets.push({ ...at, path, image, scale, free });
  }
  const [first] = targets;
  if (first === undefined) return null;
  const [selected, ...others] = paths;
  const single =
    others.length === 0 && selected !== undefined && itemAtPath(items, selected)?.kind !== 'Layer';
  const frame = single
    ? { box: first.box, rotation: first.rotation }
    : { box: bounds(targets), rotation: 0 };
  if (!(frame.box.width > 0 && frame.box.height > 0)) return null;
  return { targets, frame, single };
}

/** The handles that need no blocked value. */
export function resizeHandles(plan: ResizePlan): Handle[] {
  return HANDLES.filter((handle) => allows(plan, handle, NO_MODIFIERS));
}

/**
 * Whether resizing by `handle` needs free values only, growing and shrinking: which values it
 * needs does not depend on how far it goes.
 */
function allows(plan: ResizePlan, handle: Handle, modifiers: Modifiers): boolean {
  const { width, height } = plan.frame.box;
  return [1, -0.5].every((part) => {
    const delta = { x: handle.x * width * part, y: handle.y * height * part };
    return changesFreeOnly(plan, handle, delta, modifiers);
  });
}

/** Whether that very resize changes free values only. */
export function changesFreeOnly(
  plan: ResizePlan,
  handle: Handle,
  delta: { readonly x: number; readonly y: number },
  modifiers: Modifiers,
): boolean {
  const { items } = compute(plan, handle, delta, modifiers, false);
  return plan.targets.every((target, i) => {
    const next = items[i];
    return next === undefined || changedKeys(target, next).every((key) => target.free.has(key));
  });
}

/**
 * The resize by `handle`, dragged `delta` from where it started, in the frame's coordinates (turned
 * with it). Sizes and positions are whole pixels, sizes at least 1; it is computed from the start,
 * so rounding does not add up.
 */
export function resize(
  plan: ResizePlan,
  handle: Handle,
  delta: { readonly x: number; readonly y: number },
  modifiers: Modifiers,
): Resize {
  let applied = modifiers;
  if (applied.fromCentre && !allows(plan, handle, { ...NO_MODIFIERS, fromCentre: true })) {
    applied = { ...applied, fromCentre: false };
  }
  if (applied.keepRatio && !allows(plan, handle, applied)) {
    applied = { ...applied, keepRatio: false };
  }
  return { ...compute(plan, handle, delta, applied, true), applied };
}

/**
 * `resize` before rounding to whole pixels, with the modifiers it applied: where the pointer has
 * the sides.
 */
export function unroundedResize(
  plan: ResizePlan,
  handle: Handle,
  delta: { readonly x: number; readonly y: number },
  applied: Modifiers,
): Omit<Resize, 'applied'> {
  return compute(plan, handle, delta, applied, false);
}

/** What the handles would be on after the resize, as `ResizePlan.frame`. */
export function resizedFrame(
  { frame, single, targets }: ResizePlan,
  { items }: Pick<Resize, 'items'>,
): ResizePlan['frame'] {
  const [first] = items;
  if (single && first !== undefined) return { box: first.box, rotation: frame.rotation };
  const turned = items.map(({ box }, i) => ({ box, rotation: targets[i]?.rotation ?? 0 }));
  return { box: bounds(turned), rotation: 0 };
}

function compute(
  plan: ResizePlan,
  handle: Handle,
  delta: { readonly x: number; readonly y: number },
  { keepRatio, fromCentre }: Modifiers,
  whole: boolean,
): Omit<Resize, 'applied'> {
  const { frame, single, targets } = plan;
  const { width, height } = frame.box;
  const grow = fromCentre ? 2 : 1;
  // Past the opposite side, the frame stays 1 px wide: nothing flips.
  const factor = (side: number, length: number, moved: number) =>
    side === 0 || moved === 0 ? 1 : Math.max(1, length + grow * side * moved) / length;
  let x = factor(handle.x, width, delta.x);
  let y = factor(handle.y, height, delta.y);
  const proportional = keepRatio || (single && targets[0]?.image === true);
  // Which side of the frame a proportional resize makes whole.
  const byWidth = handle.y === 0 || (handle.x !== 0 && Math.abs(x - 1) >= Math.abs(y - 1));
  if (proportional) {
    let scale = Math.max(byWidth ? x : y, 1 / Math.min(width, height));
    if (single && whole && targets[0]?.image === true) {
      const length = byWidth ? width : height;
      scale = scale === 1 ? 1 : Math.max(1, Math.round(length * scale)) / length;
    }
    x = scale;
    y = scale;
  }
  return single
    ? resizeOne(plan, handle, x, y, fromCentre, whole)
    : resizeMany(plan, handle, x, y, fromCentre, whole);
}

/** One item, in its own directions: the opposite side or corner, or the centre, stays in place. */
function resizeOne(
  { targets: [target] }: ResizePlan,
  handle: Handle,
  x: number,
  y: number,
  fromCentre: boolean,
  whole: boolean,
): Omit<Resize, 'applied'> {
  if (target === undefined) throw new Error('A resize plan has a target');
  const { box, rotation, image } = target;
  const size = (length: number, factor: number) => {
    if (factor === 1) return length;
    const next = length * factor;
    return whole && !image ? Math.max(1, Math.round(next)) : next;
  };
  const width = size(box.width, x);
  const height = size(box.height, y);
  // How far the centre goes, along the item's own axes, for the anchored point to stay.
  const along = fromCentre ? 0 : (handle.x * (width - box.width)) / 2;
  const down = fromCentre ? 0 : (handle.y * (height - box.height)) / 2;
  const { cos, sin } = turn(rotation);
  const next = place(
    box,
    {
      x: box.left + box.width / 2 + along * cos - down * sin,
      y: box.top + box.height / 2 + along * sin + down * cos,
    },
    { width, height },
    whole,
  );
  return {
    items: [{ box: next, scale: target.scale * (image ? x : 1) }],
    size: { width, height },
  };
}

/**
 * Several items: their centres scale with the frame, their sizes along their own axes, which skews
 * nothing.
 */
function resizeMany(
  { targets, frame }: ResizePlan,
  handle: Handle,
  x: number,
  y: number,
  fromCentre: boolean,
  whole: boolean,
): Omit<Resize, 'applied'> {
  const outer = frame.box;
  // The point that does not move: the opposite side or corner, or the centre.
  const fixed = (side: number, start: number, length: number) =>
    start + (length / 2) * (fromCentre ? 1 : 1 - side);
  const anchor = {
    x: fixed(handle.x, outer.left, outer.width),
    y: fixed(handle.y, outer.top, outer.height),
  };
  const scaled = targets.map((target) => {
    const { box, rotation, image } = target;
    const { cos, sin } = turn(rotation);
    let across = Math.hypot(x * cos, y * sin);
    let down = Math.hypot(x * sin, y * cos);
    // An image fits in the box it would have.
    if (image) across = down = Math.min(across, down);
    return {
      target,
      across,
      down,
      centre: {
        x: anchor.x + x * (box.left + box.width / 2 - anchor.x),
        y: anchor.y + y * (box.top + box.height / 2 - anchor.y),
      },
    };
  });
  // A turned item does not scale as its surroundings do: the whole is put back against the anchor.
  const around = bounds(
    scaled.map(({ target, across, down, centre }) => {
      const width = target.box.width * across;
      const height = target.box.height * down;
      const box = { left: centre.x - width / 2, top: centre.y - height / 2, width, height };
      return { box, rotation: target.rotation };
    }),
  );
  const back = (side: number, start: number, length: number, now: number, nowLength: number) =>
    fromCentre || side === 0
      ? start + length / 2 - (now + nowLength / 2)
      : side > 0
        ? start - now
        : start + length - (now + nowLength);
  const shift = {
    x: back(handle.x, outer.left, outer.width, around.left, around.width),
    y: back(handle.y, outer.top, outer.height, around.top, around.height),
  };
  const unchanged = x === 1 && y === 1;
  const items = scaled.map(({ target, across, down, centre }) => {
    const { box, image, scale } = target;
    if (unchanged) return { box, scale };
    const size = (length: number, factor: number) => {
      if (Math.abs(factor - 1) < SAME) return length;
      const next = length * factor;
      return whole && !image ? Math.max(1, Math.round(next)) : next;
    };
    // An image keeps both sides at least 1 px.
    const least = image ? 1 / Math.min(box.width, box.height) : 0;
    const next = {
      width: size(box.width, Math.max(across, least)),
      height: size(box.height, Math.max(down, least)),
    };
    const to = { x: centre.x + shift.x, y: centre.y + shift.y };
    return {
      box: place(box, to, next, whole),
      scale: image ? scale * Math.max(across, least) : scale,
    };
  });
  return { items, size: { width: outer.width * x, height: outer.height * y } };
}

/** The box of `size` about `centre`; a position that stays where it was keeps its value exactly. */
function place(
  from: Box,
  centre: { x: number; y: number },
  { width, height }: Size,
  whole: boolean,
): Box {
  const value = (old: number, next: number) =>
    Math.abs(next - old) < SAME ? old : whole ? Math.round(next) : next;
  return {
    left: value(from.left, centre.x - width / 2),
    top: value(from.top, centre.y - height / 2),
    width,
    height,
  };
}

/**
 * The package as `plan` resized leaves it, made from `start`, the package the resize started from:
 * only what differs from then is written.
 */
export function resizeItems(
  start: DashboardPackage,
  fileName: string,
  screenIndex: number,
  plan: ResizePlan,
  { items }: Resize,
): DashboardPackage {
  return plan.targets.reduce((current, target, i) => {
    const next = items[i];
    if (next === undefined) return current;
    const changed = changedKeys(target, next);
    if (changed.length === 0) return current;
    // SimHub writes an automatic size next to its scale.
    const written: readonly Key[] = target.image ? [...changed, 'Width', 'Height'] : changed;
    const values: Record<Key, number> = {
      Left: next.box.left,
      Top: next.box.top,
      Width: next.box.width,
      Height: next.box.height,
      AutoSizeScale: next.scale,
    };
    return updateItem(current, fileName, screenIndex, target.path, (item) => {
      const resized = written.reduce((result, key) => withSetting(result, key, values[key]), item);
      // A scale the resize did not change stays as the file has it.
      return changed.includes('AutoSizeScale') ? withoutDefaultScale(resized) : resized;
    });
  }, start);
}

/** For an automatic-size image, its scale stands for its size. */
function changedKeys(target: Target, next: { box: Box; scale: number }): Key[] {
  const { box, image, scale } = target;
  const changed: [Key, boolean][] = [
    ['Left', Math.abs(next.box.left - box.left) >= SAME],
    ['Top', Math.abs(next.box.top - box.top) >= SAME],
    ['Width', !image && Math.abs(next.box.width - box.width) >= SAME],
    ['Height', !image && Math.abs(next.box.height - box.height) >= SAME],
    ['AutoSizeScale', image && Math.abs(next.scale - scale) >= SAME * scale],
  ];
  return changed.filter(([, is]) => is).map(([key]) => key);
}

function turn(degrees: number): { cos: number; sin: number } {
  const radians = (degrees * Math.PI) / 180;
  const exact = (value: number) =>
    Math.abs(value - Math.round(value)) < 1e-9 ? Math.round(value) : value;
  return { cos: exact(Math.cos(radians)), sin: exact(Math.sin(radians)) };
}

/** The upright box around the turned boxes. */
function bounds(items: readonly { box: Box; rotation: number }[]): Box {
  const extents = items.map(({ box, rotation }) => {
    const { cos, sin } = turn(rotation);
    const width = Math.abs(box.width * cos) + Math.abs(box.height * sin);
    const height = Math.abs(box.width * sin) + Math.abs(box.height * cos);
    const left = box.left + (box.width - width) / 2;
    const top = box.top + (box.height - height) / 2;
    return { left, top, right: left + width, bottom: top + height };
  });
  const left = Math.min(...extents.map((extent) => extent.left));
  const top = Math.min(...extents.map((extent) => extent.top));
  return {
    left,
    top,
    width: Math.max(...extents.map((extent) => extent.right)) - left,
    height: Math.max(...extents.map((extent) => extent.bottom)) - top,
  };
}
