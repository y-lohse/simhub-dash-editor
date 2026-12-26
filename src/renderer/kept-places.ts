// Moving items to another container without moving them on screen:
// docs/decisions/0007-editing-the-open-dashboard.md.
import {
  childItems,
  childPath,
  containerOf,
  isGroup,
  itemAtPath,
  SCREEN,
} from '../model/containers';
import type { Item, Layer } from '../model/dashboard';
import { effective, GROUP_ITEM_DEFAULTS, LAYER_DEFAULTS } from '../model/defaults';
import { turnedAxes, type Axes } from '../model/geometry';
import { isSizedByImage } from '../model/image-size';
import { withSetting } from '../model/item-settings';
import { degrees, fittedTurn, halfTurns } from './fit-turn';
import { applyInverse, applyMatrix, IDENTITY, multiply, type Matrix, type Point } from './geometry';
import type { ItemOutline } from './item-outlines';
import { groupContents, itemTurn } from './item-placement';
import { sharedProperties } from './item-properties';

export type PlaceKey =
  | 'Left'
  | 'Top'
  | 'Width'
  | 'Height'
  | 'Rotation'
  | 'SkewAngleX'
  | 'SkewAngleY'
  | 'RepeatLeftOffset'
  | 'RepeatTopOffset';

/** A formula that keeps setting a value of an item meant for the container it was in. */
export interface PlaceFormula {
  /** The item's path before the move: the moved one's, or that of one in a moved layer. */
  readonly path: string;
  readonly key: PlaceKey;
}

export interface KeptPlace {
  /** The item's path before the move. */
  readonly path: string;
  /** The item as it is to be written in its new container. */
  readonly item: Item;
  /** Where the item will not stay in place, as its formulas are left alone. */
  readonly formulas: readonly PlaceFormula[];
  /**
   * The paths before the move of those that end up another length, as no skew and rotation do what
   * a slanted group did to them.
   */
  readonly reshaped: readonly string[];
}

/**
 * From the coordinates of what is in `container` (a path, or `SCREEN`) to dashboard pixels.
 * `outlines` are those of `itemOutlines` for the screen, live or as written, `items` the screen's
 * items. Null for a group that is not drawn, as it lacks a part of its box.
 */
export function contentsMatrix(
  outlines: readonly ItemOutline[],
  items: readonly Item[],
  container: string,
): Matrix | null {
  if (container === SCREEN) return IDENTITY;
  // A layer has no place of its own: what is in it is placed as the layer's siblings are.
  if (itemAtPath(items, container)?.kind === 'Layer') {
    return contentsMatrix(outlines, items, containerOf(container));
  }
  const outline = outlineAt(outlines, container);
  return outline === undefined ? null : multiply(outline.matrix, groupContents(outline.box));
}

/**
 * The items at `paths` with the position, rotation and skew that keep them as they are on screen in a
 * container whose contents `to` takes to dashboard pixels (`contentsMatrix`, of any screen).
 * `items` are the screen's items as written, `outlines` where they are now, live or as written.
 *
 * - What is in a layer moves with it: a layer has no position, so its items' ones change.
 * - An item that leaves a group that lines up its items keeps the place and size the group gave it.
 * - A group that lines up its items places those moved into it itself, whatever this gives.
 * - A property with a formula gets the written value that keeps the written place; the formula goes
 *   on giving the old one, and is listed.
 * - An item that is not drawn, as it lacks a part of its box, stays as it is.
 */
export function keptPlaces(
  outlines: readonly ItemOutline[],
  items: readonly Item[],
  paths: readonly string[],
  to: Matrix,
): KeptPlace[] {
  return paths.map((path) => {
    const item = itemAtPath(items, path);
    if (item === undefined) throw new Error(`There is no item at ${path}`);
    const from = contentsMatrix(outlines, items, containerOf(path));
    if (from === null) return { path, item, formulas: [], reshaped: [] };
    return keptPlace({ outlines, items, from, to, change: changeBetween(from, to) }, item, path);
  });
}

interface Move {
  readonly outlines: readonly ItemOutline[];
  readonly items: readonly Item[];
  readonly from: Matrix;
  readonly to: Matrix;
  readonly change: Change;
}

/** What the old container does to directions and the new one does not. */
interface Change {
  /** Where the old container's directions go in the new one. */
  readonly axes: Axes;
  /** The degrees it turns by; null when it slants or stretches as well. */
  readonly turn: number | null;
}

function changeBetween(from: Matrix, to: Matrix): Change {
  const across = (point: Point) => applyInverse(to, applyMatrix(from, point));
  const start = across({ x: 0, y: 0 });
  const right = across({ x: 1, y: 0 });
  const down = across({ x: 0, y: 1 });
  const axes = {
    a: right.x - start.x,
    b: right.y - start.y,
    c: down.x - start.x,
    d: down.y - start.y,
  };
  const { a, b, c, d } = axes;
  const same = (one: number, other: number) => Math.abs(one - other) < 1e-9;
  const rigid = same(a, d) && same(b, -c) && same(Math.hypot(a, b), 1);
  return { axes, turn: rigid ? tidy(halfTurns(degrees(Math.atan2(b, a)))) : null };
}

function keptPlace(move: Move, item: Item, path: string): KeptPlace {
  if (item.kind === 'Layer') return keptLayer(move, item, path);
  const outline = outlineAt(move.outlines, path);
  if (outline === undefined) return { path, item, formulas: [], reshaped: [] };
  const { from, to, change } = move;
  const { box } = outline;
  const written = sharedProperties(item);
  const byGroup = setByGroup(move.items, path);
  // Where the item is without the formulas that will go on giving their value of now.
  const start = (key: 'Left' | 'Top', drawn: number) =>
    isBound(item, key) && !byGroup.has(key) ? (written[key] ?? drawn) : drawn;
  const left = start('Left', box.left);
  const top = start('Top', box.top);
  const centre = { x: left + box.width / 2, y: top + box.height / 2 };
  const kept = applyInverse(to, applyMatrix(from, centre));
  const own = itemTurn(written);
  const values: [PlaceKey, number | undefined, number][] = [
    ['Left', written.Left, kept.x - box.width / 2],
    ['Top', written.Top, kept.y - box.height / 2],
  ];
  if (!sizesItself(item)) {
    if (byGroup.has('Width')) values.push(['Width', written.Width, box.width]);
    if (byGroup.has('Height')) values.push(['Height', written.Height, box.height]);
  }
  const { turn } = change;
  let reshaped = false;
  if (turn === null) {
    const fitted = fittedTurn(product(change.axes, turnedAxes(own)), own.rotation);
    reshaped = !fitted.exact;
    values.push(
      ['Rotation', own.rotation, fitted.turn.rotation],
      ['SkewAngleX', own.skewX, fitted.turn.skewX],
      ['SkewAngleY', own.skewY, fitted.turn.skewY],
    );
  } else if (turn !== 0) {
    values.push(['Rotation', own.rotation, halfTurns(own.rotation + turn)]);
  }
  const placed = withPlace(item, path, values, (key, value) => {
    if (byGroup.has(key) || turn !== 0) return true;
    return !near(value, key === 'Left' ? left : top);
  });
  return { ...placed, reshaped: reshaped ? [path] : [] };
}

function product(outer: Axes, inner: Axes): Axes {
  return multiply({ ...outer, e: 0, f: 0 }, { ...inner, e: 0, f: 0 });
}

/** What is in the layer, kept in place, and its copies in line with it. */
function keptLayer(move: Move, layer: Layer, path: string): KeptPlace {
  const children = childItems(layer).map((child, index) =>
    keptPlace(move, child, childPath(path, index)),
  );
  const contents = children.map(({ item }) => item);
  const unchanged = contents.every((child, index) => child === layer.props.Childrens?.[index]);
  const moved = unchanged ? layer : { ...layer, props: { ...layer.props, Childrens: contents } };
  const own = withPlace(moved, path, copyOffsets(move, layer), () => true);
  return {
    ...own,
    formulas: [...own.formulas, ...children.flatMap(({ formulas }) => formulas)],
    reshaped: children.flatMap((child) => child.reshaped),
  };
}

/** The way from one copy of the layer to the next, in the new container's directions. */
function copyOffsets(move: Move, layer: Layer): [PlaceKey, number, number][] {
  const { props } = layer;
  const repeats =
    effective(props, LAYER_DEFAULTS, 'Repetitions') > 0 || isBound(layer, 'Repetitions');
  const { axes, turn } = move.change;
  if (!repeats || turn === 0) return [];
  const left = effective(props, LAYER_DEFAULTS, 'RepeatLeftOffset');
  const top = effective(props, LAYER_DEFAULTS, 'RepeatTopOffset');
  return [
    ['RepeatLeftOffset', left, axes.a * left + axes.c * top],
    ['RepeatTopOffset', top, axes.b * left + axes.d * top],
  ];
}

/**
 * The item with each of `values` (its key, the value it has and the one to write), and the
 * formulas among them that `misplaces` says no longer fit.
 */
function withPlace(
  item: Item,
  path: string,
  values: readonly [PlaceKey, number | undefined, number][],
  misplaces: (key: PlaceKey, value: number) => boolean,
): Omit<KeptPlace, 'reshaped'> {
  let placed = item;
  const formulas: PlaceFormula[] = [];
  for (const [key, current, exact] of values) {
    const value = tidy(exact);
    const bound = isBound(item, key);
    if (bound && misplaces(key, value)) formulas.push({ path, key });
    // A formula can stand in for a key the file does not write.
    if (bound && current === undefined) continue;
    if (current === undefined || !near(value, current)) placed = withSetting(placed, key, value);
  }
  return { path, item: placed, formulas };
}

function outlineAt(outlines: readonly ItemOutline[], path: string): ItemOutline | undefined {
  return outlines.find((outline) => outline.path === path && !outline.copy);
}

/** What the item's container sets of its box, when that is a group that lines up its items. */
function setByGroup(items: readonly Item[], path: string): ReadonlySet<PlaceKey> {
  const container = containerOf(path);
  const group = container === SCREEN ? undefined : itemAtPath(items, container);
  if (group === undefined || !isGroup(group)) return new Set();
  const { props } = group;
  switch (effective(props, GROUP_ITEM_DEFAULTS, 'ChildsPositioning')) {
    case 1:
      return new Set([
        'Top',
        ...setAcross(
          effective(props, GROUP_ITEM_DEFAULTS, 'ChildAlignmentHorizontal'),
          'Left',
          'Width',
        ),
      ]);
    case 2:
      return new Set([
        'Left',
        ...setAcross(
          effective(props, GROUP_ITEM_DEFAULTS, 'ChildAlignmentVertical'),
          'Top',
          'Height',
        ),
      ]);
    case 3:
      return new Set(['Left', 'Top', 'Width', 'Height']);
    default:
      return new Set();
  }
}

/** What a stack sets across its direction: docs/format/simhub-item-model.md, layout maths. */
function setAcross(alignment: number, position: PlaceKey, size: PlaceKey): PlaceKey[] {
  if (alignment === 4) return [position, size];
  return alignment === 1 || alignment === 2 || alignment === 3 ? [position] : [];
}

/** Whether the item is drawn in a size other than the one it is given. */
function sizesItself(item: Item): boolean {
  return isSizedByImage(item) || (item.kind === 'WidgetItem' && item.props.AutoSize === true);
}

function isBound(item: Item, key: string): boolean {
  const bindings: unknown = item.props['Bindings'];
  return typeof bindings === 'object' && bindings !== null && Object.hasOwn(bindings, key);
}

/** Without the rounding errors of the matrices: a whole number, or six decimals. */
function tidy(value: number): number {
  const whole = Math.round(value);
  // Adding 0 turns -0 into 0.
  return (near(value, whole) ? whole : Math.round(value * 1e6) / 1e6) + 0;
}

function near(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-4;
}
