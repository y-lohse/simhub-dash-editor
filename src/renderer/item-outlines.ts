import type { Item, Layer, Screen } from '../model/dashboard';
import { insideRoundedBox, type RoundedBox } from './border-geometry';
import {
  applyInverse,
  applyMatrix,
  boxCorners,
  clipPolygon,
  IDENTITY,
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
  groupChildBoxes,
  groupContents,
  itemBox,
  itemRotation,
  layerCopy,
  layerRepetitions,
  newCopyBudget,
  opacityFraction,
  shownWidget,
  takeCopyVisits,
  widgetBox,
  type CopyBudget,
} from './item-placement';
import { itemLabel, sharedProperties } from './item-properties';
import type { ScreenAssets } from './render-screen';

/** An edge that cuts off what lies outside it, in the coordinates `matrix` takes to the dashboard's. */
interface Clip {
  readonly matrix: Matrix;
  readonly content: Box;
  readonly outer: RoundedBox | null;
}

/** Where an item is drawn: `matrix` takes `box` to dashboard pixels, the item's rotation included. */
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
  /** The screen's edge, then those of the groups it is in. */
  readonly clips: readonly Clip[];
}

/** The part of `ScreenAssets` that says where items are. */
export type OutlineAssets = Pick<
  ScreenAssets<Size>,
  'images' | 'widgets' | 'widgetScreens' | 'layerCopies'
>;

interface Walk {
  readonly screen: Screen;
  readonly assets: OutlineAssets;
  readonly copyBudget: CopyBudget;
  readonly outlines: ItemOutline[];
}

/** What an item sits in. */
interface Container {
  readonly matrix: Matrix;
  readonly clips: readonly Clip[];
  readonly hidden: boolean;
  readonly inLayerCopy: boolean;
}

/** The boxes around the visible and around all items of a container, in its coordinates. */
interface Extent {
  readonly visible: Box | null;
  readonly all: Box | null;
}

const NOTHING: Extent = { visible: null, all: null };

/**
 * The outline of every item `renderScreen` places on `screen`, live or as the file writes it, back
 * to front; hidden ones too, except in extra copies of a layer. A container comes before its items,
 * a layer after them. An item without a box and a layer without contents have none.
 */
export function itemOutlines(base: Size, screen: Screen, assets: OutlineAssets): ItemOutline[] {
  const walk: Walk = { screen, assets, copyBudget: newCopyBudget(), outlines: [] };
  const edge = { matrix: IDENTITY, content: { left: 0, top: 0, ...base }, outer: null };
  const root = { matrix: IDENTITY, clips: [edge], hidden: false, inLayerCopy: false };
  for (const [index, item] of (screen.Items ?? []).entries()) {
    addItem(item, String(index), undefined, root, walk);
  }
  return walk.outlines;
}

function addItem(
  item: Item,
  path: string,
  placed: Box | undefined,
  container: Container,
  walk: Walk,
): Extent {
  const { inLayerCopy } = container;
  if (inLayerCopy && !takeCopyVisits(walk.copyBudget, 1, [])) return NOTHING;
  const props = sharedProperties(item);
  const hidden = container.hidden || !isShown(item);
  if (inLayerCopy && (hidden || item.kind === 'WidgetItem')) return NOTHING;
  if (item.kind === 'Layer') return addLayer(item, path, { ...container, hidden }, walk);

  const own = itemBox(item, placed, walk.assets.images, []);
  if (!own.ok) return NOTHING;
  let { box } = own;
  if (item.kind === 'WidgetItem') {
    const shown = shownWidget(item, path, walk.assets, new Set([walk.screen]));
    if (shown.ok) box = widgetBox(item, box, shown.base);
  }
  const rotation = itemRotation(props, box);
  const matrix = multiply(container.matrix, rotation);
  const { clips } = container;
  walk.outlines.push({
    path: originalPath(path),
    copy: inLayerCopy,
    layer: false,
    box,
    matrix,
    hidden,
    clips,
  });
  if (item.kind === 'GroupItem') {
    const children = item.props.Childrens ?? [];
    if (!inLayerCopy || takeCopyVisits(walk.copyBudget, children.length, [])) {
      const { content, outer } = itemShape(box, item.props, itemLabel(item), []);
      const inside: Container = {
        matrix: multiply(matrix, groupContents(box)),
        clips: [...clips, { matrix, content, outer }],
        hidden,
        inLayerCopy,
      };
      const boxes = groupChildBoxes(item, box, inLayerCopy, []);
      for (const [index, child] of children.entries()) {
        addItem(child, `${path}.${String(index)}`, boxes[index], inside, walk);
      }
    }
  }
  const all = transformedBounds(box, rotation);
  return { visible: hidden ? null : all, all };
}

function addLayer(layer: Layer, path: string, container: Container, walk: Walk): Extent {
  const repeated = layerRepetitions(layer, itemLabel(layer), []);
  const hidden = container.hidden || repeated.repetitions < 0;
  const copies = hidden ? 0 : repeated.repetitions;
  let drawn = NOTHING;
  for (let i = 0; i <= copies; i++) {
    if (i > 0 && !takeCopyVisits(walk.copyBudget, 1, [])) break;
    const { children, copyPath } = layerCopy(layer, path, i, walk.assets.layerCopies);
    const offset = copyOffset(repeated, i);
    const inside: Container = {
      ...container,
      matrix: multiply(container.matrix, offset),
      hidden,
      inLayerCopy: container.inLayerCopy || i > 0,
    };
    let contents = NOTHING;
    for (const [index, child] of children.entries()) {
      contents = union(
        contents,
        addItem(child, `${copyPath}.${String(index)}`, undefined, inside, walk),
      );
    }
    const box = contents.visible ?? contents.all;
    if (box === null) continue;
    walk.outlines.push({
      path: originalPath(path),
      copy: inside.inLayerCopy,
      layer: true,
      box,
      matrix: inside.matrix,
      hidden: contents.visible === null,
      clips: container.clips,
    });
    drawn = union(drawn, {
      visible: contents.visible && transformedBounds(contents.visible, offset),
      all: contents.all && transformedBounds(contents.all, offset),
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

/** The outline's corners on the dashboard. */
export function outlineCorners({ box, matrix }: ItemOutline): Point[] {
  return boxCorners(box, matrix);
}

/**
 * The path of the frontmost visible item whose box holds the dashboard point, and that no edge cuts
 * off there. Never a layer.
 */
export function itemAtPoint(outlines: readonly ItemOutline[], point: Point): string | null {
  const hit = outlines.findLast(
    ({ layer, hidden, box, matrix, clips }) =>
      !layer &&
      !hidden &&
      insideBox(box, applyInverse(matrix, point)) &&
      clips.every((clip) => {
        const inside = applyInverse(clip.matrix, point);
        return (
          insideBox(clip.content, inside) &&
          (clip.outer === null || insideRoundedBox(clip.outer, inside))
        );
      }),
  );
  return hit?.path ?? null;
}

/** The paths of the visible items, never layers, with a part in `area` that no edge cuts off. */
export function itemsTouching(outlines: readonly ItemOutline[], area: Box): string[] {
  const touching = outlines.filter((outline) => {
    if (outline.layer || outline.hidden) return false;
    const everywhere = [...outline.clips, { matrix: IDENTITY, content: area }];
    const left = everywhere.reduce<Point[]>((polygon, { matrix, content }) => {
      const inside = polygon.map((point) => applyInverse(matrix, point));
      return clipPolygon(inside, content).map((point) => applyMatrix(matrix, point));
    }, outlineCorners(outline));
    return left.length > 0;
  });
  return [...new Set(touching.map(({ path }) => path))];
}
