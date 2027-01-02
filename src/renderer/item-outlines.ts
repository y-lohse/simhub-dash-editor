import { isGroup } from '../model/containers';
import type { Item, Layer, Screen } from '../model/dashboard';
import { insideRoundedBox, type RoundedBox } from './border-geometry';
import { buttonEnabled, buttonToggles, pressedKey } from './button-item';
import {
  applyInverse,
  applyMatrix,
  boxCorners,
  clipPolygon,
  IDENTITY,
  inflated,
  insideBox,
  multiply,
  transformedBounds,
  unionBox,
  type Box,
  type Matrix,
  type Point,
  type Size,
} from './geometry';
import { itemShape } from './item-box';
import {
  copyOffset,
  drawnBlurRadius,
  groupChildBoxes,
  groupContents,
  itemBox,
  itemTransform,
  layerCopy,
  layerRepetitions,
  newCopyBudget,
  opacityFraction,
  shownWidget,
  takeCopyVisits,
  widgetBox,
  widgetContents,
  type CopyBudget,
} from './item-placement';
import { itemLabel, sharedProperties } from './item-properties';
import type { LayerScreen, ScreenAssets } from './render-screen';

/** An edge that cuts off what lies outside it, in the coordinates `matrix` takes to the dashboard's. */
interface Clip {
  readonly matrix: Matrix;
  readonly content: Box;
  readonly outer: RoundedBox | null;
}

/** Where an item is drawn: `matrix` takes `box` to dashboard pixels, its skew and rotation included. */
export interface ItemOutline {
  /** The item's file-order indices joined by `.`; for one in an extra copy of a layer, the original's. */
  readonly path: string;
  /** Whether it is in an extra copy of a repeated layer. */
  readonly copy: boolean;
  /** Whether it is a layer, whose box surrounds its contents and is nothing drawn itself. */
  readonly layer: boolean;
  readonly box: Box;
  readonly matrix: Matrix;
  /** Nothing of it is drawn, leaving blinking aside. */
  readonly hidden: boolean;
  readonly switchedOff: boolean;
  /** The edges of the groups it is in; for `buttonAtPoint`, the screen's and the widgets' too. */
  readonly clips: readonly Clip[];
  /** Of a button: its `pressedKey`, whether it reacts to a press, and whether a click toggles it. */
  readonly button?: {
    readonly key: string;
    readonly enabled: boolean;
    readonly toggle: boolean;
  };
}

/** The part of `ScreenAssets` that says where items are. */
export type OutlineAssets = Pick<
  ScreenAssets<Size>,
  'images' | 'widgets' | 'widgetScreens' | 'layerCopies'
>;

interface Walk {
  /** The screens the walk is in, to stop at a widget cycle. */
  readonly activeScreens: Set<Screen>;
  /** Whether to go into widgets, whose items have the widget's path and `/` before their own. */
  readonly intoWidgets: boolean;
  readonly assets: OutlineAssets;
  readonly copyBudget: CopyBudget;
  readonly outlines: ItemOutline[];
  /** By path, over every copy of the layers around the item. */
  readonly extents: Map<string, Extent>;
}

/** What an item sits in. */
interface Container {
  readonly matrix: Matrix;
  readonly clips: readonly Clip[];
  readonly hidden: boolean;
  readonly switchedOff: boolean;
  readonly inLayerCopy: boolean;
}

/** The boxes around the visible and around all items of a container, in its coordinates. */
export interface Extent {
  readonly visible: Box | null;
  readonly all: Box | null;
}

const NOTHING: Extent = { visible: null, all: null };

/** How far an item goes by its outline, and by what is painted: a blur spreads past the outline. */
interface Reach {
  readonly outlined: Extent;
  readonly painted: Extent;
}

const NOWHERE: Reach = { outlined: NOTHING, painted: NOTHING };

/**
 * The outline of every item `renderScreen` places on `screen`, live or as the file writes it, back
 * to front; hidden ones too, except in extra copies of a layer. A container comes before its items,
 * a layer after them. An item without a box and a layer without contents have none.
 */
export function itemOutlines(base: Size, screen: Screen, assets: OutlineAssets): ItemOutline[] {
  return walked(base, screen, assets, false).outlines;
}

/**
 * The outlines, and by path how far each item reaches in the coordinates of its container, its skew,
 * rotation, blur and a layer's copies included: what a group around it has to hold not to cut it off.
 */
export function outlinesAndExtents(
  base: Size,
  screen: Screen,
  assets: OutlineAssets,
): { outlines: ItemOutline[]; extents: ReadonlyMap<string, Extent> } {
  const { outlines, extents } = walked(base, screen, assets, false);
  return { outlines, extents };
}

/**
 * The frontmost button at the dashboard point among `screens`, drawn the first lowest, widgets'
 * buttons included; null when there is none, or it is disabled.
 */
export function buttonAtPoint(
  base: Size,
  screens: readonly Pick<LayerScreen, 'screen' | 'widgetScreens' | 'layerCopies'>[],
  assets: OutlineAssets,
  point: Point,
): { key: string; toggle: boolean } | null {
  for (const { screen, widgetScreens, layerCopies } of screens.toReversed()) {
    const { outlines } = walked(base, screen, { ...assets, widgetScreens, layerCopies }, true);
    const hit = outlines.findLast(
      (outline) => outline.button !== undefined && !outline.hidden && holds(outline, point),
    );
    if (hit?.button !== undefined) {
      const { key, toggle, enabled } = hit.button;
      return enabled ? { key, toggle } : null;
    }
  }
  return null;
}

function walked(base: Size, screen: Screen, assets: OutlineAssets, intoWidgets: boolean): Walk {
  const walk: Walk = {
    activeScreens: new Set([screen]),
    intoWidgets,
    assets,
    copyBudget: newCopyBudget(),
    outlines: [],
    extents: new Map(),
  };
  const edge = { matrix: IDENTITY, content: { left: 0, top: 0, ...base }, outer: null };
  // The editor shows what lies outside the screen; buttons are tried as in SimHub.
  const clips = intoWidgets ? [edge] : [];
  const root = { matrix: IDENTITY, clips, hidden: false, switchedOff: false, inLayerCopy: false };
  for (const [index, item] of (screen.Items ?? []).entries()) {
    addItem(item, String(index), undefined, root, walk);
  }
  return walk;
}

function addItem(
  item: Item,
  path: string,
  placed: Box | undefined,
  container: Container,
  walk: Walk,
): Reach {
  const reach = outlineItem(item, path, placed, container, walk);
  const key = originalPath(path);
  walk.extents.set(key, union(walk.extents.get(key) ?? NOTHING, reach.painted));
  return reach;
}

function outlineItem(
  item: Item,
  path: string,
  placed: Box | undefined,
  container: Container,
  walk: Walk,
): Reach {
  const { inLayerCopy } = container;
  if (inLayerCopy && !takeCopyVisits(walk.copyBudget, 1, [])) return NOWHERE;
  const props = sharedProperties(item);
  const switchedOff = container.switchedOff || props.Visible === false;
  const hidden = container.hidden || !isShown(item);
  if (inLayerCopy && (hidden || item.kind === 'WidgetItem')) return NOWHERE;
  if (item.kind === 'Layer')
    return addLayer(item, path, { ...container, hidden, switchedOff }, walk);

  const own = itemBox(item, placed, walk.assets.images, []);
  if (!own.ok) return NOWHERE;
  let { box } = own;
  const widget =
    item.kind === 'WidgetItem'
      ? shownWidget(item, path, walk.assets, walk.activeScreens)
      : undefined;
  if (item.kind === 'WidgetItem' && widget?.ok === true) box = widgetBox(item, box, widget.base);
  const turned = itemTransform(props, box);
  const matrix = multiply(container.matrix, turned);
  const { clips } = container;
  walk.outlines.push({
    path: originalPath(path),
    copy: inLayerCopy,
    layer: false,
    box,
    matrix,
    hidden,
    switchedOff,
    clips,
    ...(item.kind === 'ButtonItem'
      ? {
          button: {
            key: pressedKey(item, path),
            enabled: buttonEnabled(item.props),
            toggle: buttonToggles(item.props),
          },
        }
      : {}),
  });
  if (walk.intoWidgets && widget?.ok === true && item.kind === 'WidgetItem') {
    const { content, outer } = itemShape(box, item.props, itemLabel(item), []);
    const origin = multiply(matrix, widgetContents(box, widget.base));
    const inside: Container = {
      matrix: origin,
      clips: [
        ...clips,
        { matrix, content, outer },
        { matrix: origin, content: { left: 0, top: 0, ...widget.base }, outer: null },
      ],
      hidden,
      switchedOff,
      inLayerCopy,
    };
    walk.activeScreens.add(widget.screen);
    const own = { ...walk, assets: { ...walk.assets, images: widget.widget.images } };
    const items = (widget.computed?.screen ?? widget.screen).Items ?? [];
    for (const [index, child] of items.entries()) {
      addItem(child, `${path}/${String(index)}`, undefined, inside, own);
    }
    walk.activeScreens.delete(widget.screen);
  }
  if (isGroup(item)) {
    const children = item.props.Childrens ?? [];
    if (!inLayerCopy || takeCopyVisits(walk.copyBudget, children.length, [])) {
      const { content, outer } = itemShape(box, item.props, itemLabel(item), []);
      const inside: Container = {
        matrix: multiply(matrix, groupContents(box)),
        clips: [...clips, { matrix, content, outer }],
        hidden,
        switchedOff,
        inLayerCopy,
      };
      const boxes = groupChildBoxes(item, box, inLayerCopy, []);
      for (const [index, child] of children.entries()) {
        addItem(child, `${path}.${String(index)}`, boxes[index], inside, walk);
      }
    }
  }
  const reaching = (all: Box) => ({ visible: hidden ? null : all, all });
  const outlined = transformedBounds(box, turned);
  return {
    outlined: reaching(outlined),
    painted: reaching(inflated(outlined, drawnBlurRadius(item))),
  };
}

function addLayer(layer: Layer, path: string, container: Container, walk: Walk): Reach {
  const repeated = layerRepetitions(layer, itemLabel(layer), []);
  const hidden = container.hidden || repeated.repetitions < 0;
  const copies = hidden ? 0 : repeated.repetitions;
  let drawn = NOWHERE;
  for (let i = 0; i <= copies; i++) {
    if (i > 0 && !takeCopyVisits(walk.copyBudget, 1, [])) break;
    const { children, copyPath } = layerCopy(layer, path, i, walk.assets.layerCopies);
    const offset = copyOffset(repeated, i);
    const inside: Container = {
      ...container,
      matrix: multiply(container.matrix, offset),
      hidden,
      switchedOff: container.switchedOff || repeated.repetitions < 0,
      inLayerCopy: container.inLayerCopy || i > 0,
    };
    let contents = NOWHERE;
    for (const [index, child] of children.entries()) {
      contents = both(
        contents,
        addItem(child, `${copyPath}.${String(index)}`, undefined, inside, walk),
      );
    }
    const box = contents.outlined.visible ?? contents.outlined.all;
    if (box === null) continue;
    walk.outlines.push({
      path: originalPath(path),
      copy: inside.inLayerCopy,
      layer: true,
      box,
      matrix: inside.matrix,
      hidden: contents.outlined.visible === null,
      switchedOff: inside.switchedOff,
      clips: container.clips,
    });
    const shifted = ({ visible, all }: Extent) => ({
      visible: visible && transformedBounds(visible, offset),
      all: all && transformedBounds(all, offset),
    });
    drawn = both(drawn, {
      outlined: shifted(contents.outlined),
      painted: shifted(contents.painted),
    });
  }
  return drawn;
}

/** Whether the item is drawn, now or in the other half of its blink. */
function isShown(item: Item): boolean {
  const props = sharedProperties(item);
  if (props.Visible === false) return false;
  // A computed item in the hidden half of its blink has Opacity 0 (docs/format/simhub-item-model.md,
  // "Blinking in a frame"), so what its opacity is otherwise cannot be told.
  const blinks = item.kind !== 'Opaque' && item.props.BlinkEnabled === true;
  return blinks || opacityFraction(props) > 0;
}

/** Without the copy numbers of repeated layers. */
function originalPath(path: string): string {
  return path.replace(/@\d+/g, '');
}

function union(a: Extent, b: Extent): Extent {
  return { visible: unionBox(a.visible, b.visible), all: unionBox(a.all, b.all) };
}

function both(a: Reach, b: Reach): Reach {
  return { outlined: union(a.outlined, b.outlined), painted: union(a.painted, b.painted) };
}

/** The outline's corners on the dashboard. */
export function outlineCorners({ box, matrix }: ItemOutline): Point[] {
  return boxCorners(box, matrix);
}

/**
 * The path of the frontmost switched-on item whose box holds the dashboard point, and that no edge cuts
 * off there. Never a layer.
 */
export function itemAtPoint(outlines: readonly ItemOutline[], point: Point): string | null {
  const hit = outlines.findLast(
    (outline) => !outline.layer && !outline.switchedOff && holds(outline, point),
  );
  return hit?.path ?? null;
}

/** Whether the item's box holds the point, and no edge cuts it off there. */
function holds({ box, matrix, clips }: ItemOutline, point: Point): boolean {
  return (
    insideBox(box, applyInverse(matrix, point)) &&
    clips.every((clip) => {
      const inside = applyInverse(clip.matrix, point);
      return (
        insideBox(clip.content, inside) &&
        (clip.outer === null || insideRoundedBox(clip.outer, inside))
      );
    })
  );
}

/** The paths of the switched-on items, never layers, with a part in `area` that no edge cuts off. */
export function itemsTouching(outlines: readonly ItemOutline[], area: Box): string[] {
  const touching = outlines.filter((outline) => {
    if (outline.layer || outline.switchedOff) return false;
    const everywhere = [...outline.clips, { matrix: IDENTITY, content: area }];
    const left = everywhere.reduce<Point[]>((polygon, { matrix, content }) => {
      const inside = polygon.map((point) => applyInverse(matrix, point));
      return clipPolygon(inside, content).map((point) => applyMatrix(matrix, point));
    }, outlineCorners(outline));
    return left.length > 0;
  });
  return [...new Set(touching.map(({ path }) => path))];
}
