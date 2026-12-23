import {
  INVALID_VALUES,
  type Dashboard,
  type GroupItem,
  type Item,
  type Layer,
  type Screen,
  type WidgetItem,
} from '../model/dashboard';
import {
  effective,
  GROUP_ITEM_DEFAULTS,
  ITEM_DEFAULTS,
  LAYER_DEFAULTS,
  MAX_LAYER_REPETITIONS,
} from '../model/defaults';
import { layoutGroupChildren } from '../model/group-layout';
import { compositeOpacity } from './composite-opacity';
import { cssColor } from './css-color';
import { drawEllipseContent } from './ellipse-item';
import { rotationAboutCentre, transformedBounds, type Box, type Size } from './geometry';
import { drawGradientContent } from './gradient-item';
import { drawImageContent, imageItemBox, shownImage } from './image-item';
import type { LoadedImage } from './images';
import { drawItemBox } from './item-box';
import { drawGaugeContent } from './linear-gauge-item';
import {
  itemLabel,
  ownBox,
  sharedProperties,
  typeName,
  type SharedProperties,
} from './item-properties';
import { drawPlaceholder, placeholderBounds } from './placeholder';
import type { ImageDrawing, RenderContext } from './render-context';
import { drawText, type TextFonts } from './text-item';

export interface RenderResult {
  /** Problems in the file that change what is drawn, for the user. */
  warnings: string[];
}

/** The dashboard's `BaseWidth` × `BaseHeight`; null when either is missing or not positive. */
export function baseSize(dashboard: Dashboard): Size | null {
  const { BaseWidth, BaseHeight } = dashboard;
  if (BaseWidth === undefined || BaseHeight === undefined) return null;
  if (
    !Number.isFinite(BaseWidth) ||
    !Number.isFinite(BaseHeight) ||
    BaseWidth <= 0 ||
    BaseHeight <= 0
  )
    return null;
  return { width: BaseWidth, height: BaseHeight };
}

/** The context `renderScreen` draws on, with `Bitmap` the type of the decoded images. */
export type ScreenContext<Bitmap> = RenderContext &
  ImageDrawing<Bitmap> &
  Pick<CanvasRenderingContext2D, 'setTransform'> & { readonly canvas: Size };

/** What a screen is drawn with, loaded beforehand: fonts (`loadFonts`) and images (`loadImages`). */
export interface ScreenAssets<Bitmap> {
  fonts: TextFonts;
  images: ReadonlyMap<string, LoadedImage<Bitmap>>;
  widgets: ReadonlyMap<string, WidgetAssets<Bitmap>>;
  /**
   * Computed screens of widget instances, by the WidgetItem's path (item indices joined by `.`;
   * inside a widget, after the instance's path and `/`). An instance without one shows its file's
   * screen at `InitialScreenIndex`.
   */
  widgetScreens: ReadonlyMap<string, WidgetScreen>;
  /**
   * Computed children of layers' extra copies, by the layer's path, `@` and the copy number (`3@2`;
   * the original is copy 1). The items of an extra copy have paths starting with its key
   * (`3@2.0`). A copy without one shows the layer's own children.
   */
  layerCopies: ReadonlyMap<string, readonly Item[]>;
  /**
   * Layer screens of the same dashboard drawn with the screen, each list the first lowest: `below`
   * under it, `above` over it. Static renders draw none. Layer screens don't paint their own
   * background, nor does the screen when a layer is drawn under it.
   */
  layerScreens: { below: readonly LayerScreen[]; above: readonly LayerScreen[] };
  createSurface: (width: number, height: number) => { ctx: ScreenContext<Bitmap>; bitmap: Bitmap };
}

export interface WidgetScreen {
  /** The index of the screen in the widget file's `Screens`. */
  screenIndex: number;
  screen: Screen;
}

/** A screen drawn under or over another, with its own computed widget screens and layer copies. */
export interface LayerScreen {
  screen: Screen;
  widgetScreens: ScreenAssets<unknown>['widgetScreens'];
  layerCopies: ScreenAssets<unknown>['layerCopies'];
}

export interface WidgetAssets<Bitmap> {
  dashboard: Dashboard;
  images: ScreenAssets<Bitmap>['images'];
}

const MAX_COPY_VISITS = 10_000;

interface CopyBudget {
  remaining: number;
}

interface ActiveAssets<Bitmap> extends ScreenAssets<Bitmap> {
  activeScreens: Set<Screen>;
  inLayerCopy: boolean;
  copyBudget: CopyBudget;
  copyWarnings: string[];
}

/**
 * Draws one screen of `dashboard`. `ctx` must map one unit to one base pixel, with the base area
 * (`base`) at the origin, and `assets` must already be loaded. Bindings are not evaluated: every
 * property uses its literal value.
 */
export function renderScreen<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  dashboard: Dashboard,
  screen: Screen,
  assets: ScreenAssets<Bitmap>,
): RenderResult {
  const warnings: string[] = [];
  const copyWarnings: string[] = [];
  ctx.clearRect(0, 0, base.width, base.height);
  fillBackground(ctx, base, dashboard.BackgroundColor, 'The dashboard', warnings);
  const { below, above } = assets.layerScreens;
  const main = { screen, widgetScreens: assets.widgetScreens, layerCopies: assets.layerCopies };
  for (const layer of [...below, main, ...above]) {
    // docs/format/simhub-item-model.md, "Overlay and layer screens": backgrounds.
    const ownBackground = layer === main && below.length === 0;
    drawScreenLayer(
      ctx,
      base,
      layer.screen,
      ownBackground,
      '',
      {
        ...assets,
        widgetScreens: layer.widgetScreens,
        layerCopies: layer.layerCopies,
        activeScreens: new Set([layer.screen]),
        inLayerCopy: false,
        copyBudget: { remaining: MAX_COPY_VISITS },
        copyWarnings,
      },
      warnings,
    );
  }
  const originalWarnings = new Set(warnings);
  for (const warning of new Set(copyWarnings)) {
    if (!originalWarnings.has(warning)) warnings.push(warning);
  }
  return { warnings };
}

function drawScreenContents<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  dashboard: Dashboard,
  screen: Screen,
  pathPrefix: string,
  assets: ActiveAssets<Bitmap>,
  warnings: string[],
): void {
  fillBackground(ctx, base, dashboard.BackgroundColor, 'The dashboard', warnings);
  drawScreenLayer(ctx, base, screen, true, pathPrefix, assets, warnings);
}

/** The screen's items, over what is already drawn, after its own background if `ownBackground`. */
function drawScreenLayer<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  screen: Screen,
  ownBackground: boolean,
  pathPrefix: string,
  assets: ActiveAssets<Bitmap>,
  warnings: string[],
): void {
  if (ownBackground) {
    fillBackground(ctx, base, screen.BackgroundColor, 'The screen', warnings);
    if (screen.Background !== undefined && screen.Background !== '') {
      warnings.push(
        `The screen's background image "${screen.Background}" (Background) is not drawn yet.`,
      );
    }
  }
  for (const [index, item] of (screen.Items ?? []).entries()) {
    renderItem(ctx, base, item, `${pathPrefix}${String(index)}`, assets, warnings);
  }
}

function fillBackground(
  ctx: RenderContext,
  base: Size,
  color: string | undefined,
  owner: string,
  warnings: string[],
): void {
  if (color === undefined) {
    warnings.push(`${owner} has no BackgroundColor; none is painted.`);
    return;
  }
  const css = cssColor(color);
  if (css === null) {
    warnings.push(`${owner} has an invalid BackgroundColor "${color}"; none is painted.`);
    return;
  }
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, base.width, base.height);
}

/**
 * `path` is the item's path for `widgetScreens`. `placed` is the box a parent GroupItem's layout
 * gives the item, instead of its own.
 */
function renderItem<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  item: Item,
  path: string,
  assets: ActiveAssets<Bitmap>,
  warnings: string[],
  placed?: Box,
): void {
  if (assets.inLayerCopy && !takeCopyVisits(assets.copyBudget, 1, warnings)) return;
  const props = sharedProperties(item);
  const opacity = opacityFraction(props);
  if (props.Visible === false || opacity === 0) return;
  if (assets.inLayerCopy && item.kind === 'WidgetItem') {
    warnings.push(`${itemLabel(item)} is not drawn in extra layer copies.`);
    return;
  }
  if (props.Visible === undefined) {
    warnings.push(`${itemLabel(item)} has no Visible; it is drawn as visible.`);
  }
  if (item.kind === 'Layer') {
    renderLayer(ctx, base, item, path, opacity, assets, warnings);
    return;
  }

  let written = placed;
  if (written === undefined) {
    const own = writtenBox(item, props);
    if (!own.ok) {
      warnings.push(`${itemLabel(item)} is not drawn: it has no ${own.missing.join(', ')}.`);
      return;
    }
    written = own.box;
  }
  const image = item.kind === 'ImageItem' ? shownImage(item.props, assets.images) : undefined;
  const box =
    item.kind === 'ImageItem'
      ? imageItemBox(item.props, written, image, itemLabel(item), warnings)
      : written;

  if (item.kind === 'WidgetItem') {
    drawWidget(ctx, base, item, path, box, opacity, assets, warnings);
    return;
  }
  drawItemWithOpacity(
    ctx,
    box,
    props,
    opacity,
    assets,
    (target) => {
      drawItem(target, base, item, path, box, image, assets, warnings);
    },
    item.kind === 'Opaque' ? placeholderBounds(box) : box,
  );
}

function renderLayer<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  layer: Layer,
  path: string,
  opacity: number,
  assets: ActiveAssets<Bitmap>,
  warnings: string[],
): void {
  const label = itemLabel(layer);
  const { repetitions, left, top } = layerRepetitions(layer, label, warnings);
  if (repetitions < 0) return;
  const rotation = effective(layer.props, LAYER_DEFAULTS, 'Rotation');
  if (rotation !== 0) {
    warnings.push(`${label} has Rotation ${String(rotation)}, which SimHub ignores on layers.`);
  }

  const own = layer.props.Childrens ?? [];
  if (own.length === 0) return;
  const copyAssets = { ...assets, inLayerCopy: true };
  for (let i = 0; i <= repetitions; i++) {
    const active = i === 0 ? assets : copyAssets;
    const visitWarnings = i === 0 ? warnings : assets.copyWarnings;
    if (i > 0 && !takeCopyVisits(active.copyBudget, 1, visitWarnings)) break;
    const { children, copyPath } = layerCopy(layer, path, i, assets);
    const bounds = opacity === 1 ? null : layerChildrenBounds(children, copyPath, assets);
    ctx.save();
    if (i > 0) ctx.transform(1, 0, 0, 1, i * left, i * top);
    compositeOpacity(ctx, opacity, assets.createSurface, bounds, (target) => {
      for (const [index, child] of children.entries()) {
        renderItem(target, base, child, `${copyPath}.${String(index)}`, active, visitWarnings);
        if (active.inLayerCopy && active.copyBudget.remaining < 0) break;
      }
    });
    ctx.restore();
  }
}

/** The children and path of the layer's copy `index` (0 for the original). */
function layerCopy<Bitmap>(
  layer: Layer,
  path: string,
  index: number,
  assets: ScreenAssets<Bitmap>,
) {
  const own = layer.props.Childrens ?? [];
  if (index === 0) return { children: own, copyPath: path };
  const copyPath = `${path}@${String(index + 1)}`;
  return { children: assets.layerCopies.get(copyPath) ?? own, copyPath };
}

function writtenBox(item: Item, props: SharedProperties) {
  return ownBox(
    item.kind === 'WidgetItem' && item.props.AutoSize === true
      ? { ...props, Width: props.Width ?? 0, Height: props.Height ?? 0 }
      : props,
  );
}

function layerChildrenBounds<Bitmap extends Size>(
  children: readonly Item[],
  path: string,
  assets: ScreenAssets<Bitmap>,
): Box | null {
  let bounds: Box | null = null;
  const include = (box: Box) => {
    if (!Object.values(box).every(Number.isFinite)) return;
    if (bounds === null) {
      bounds = box;
      return;
    }
    const left = Math.min(bounds.left, box.left);
    const top = Math.min(bounds.top, box.top);
    bounds = {
      left,
      top,
      width: Math.max(bounds.left + bounds.width, box.left + box.width) - left,
      height: Math.max(bounds.top + bounds.height, box.top + box.height) - top,
    };
  };
  for (const [index, child] of children.entries()) {
    const props = sharedProperties(child);
    if (props.Visible === false || opacityFraction(props) === 0) continue;
    if (child.kind === 'Layer') {
      const childPath = `${path}.${String(index)}`;
      const { repetitions, left, top } = layerRepetitions(child, itemLabel(child), []);
      if (repetitions < 0) continue;
      const box = layerChildrenBounds(child.props.Childrens ?? [], childPath, assets);
      if (box !== null) {
        // Copies drawing the layer's own children are translations along the same vector; the
        // endpoints bound them.
        include(box);
        include({ ...box, left: box.left + repetitions * left, top: box.top + repetitions * top });
      }
      for (let copy = 1; copy <= repetitions; copy++) {
        const { children: copied, copyPath } = layerCopy(child, childPath, copy, assets);
        if (copied === child.props.Childrens) continue;
        const copyBox = layerChildrenBounds(copied, copyPath, assets);
        if (copyBox !== null) {
          include({ ...copyBox, left: copyBox.left + copy * left, top: copyBox.top + copy * top });
        }
      }
      continue;
    }
    const own = writtenBox(child, props);
    if (!own.ok) continue;
    const box =
      child.kind === 'ImageItem'
        ? imageItemBox(
            child.props,
            own.box,
            shownImage(child.props, assets.images),
            itemLabel(child),
            [],
          )
        : own.box;
    const rotation = effective(props, ITEM_DEFAULTS, 'Rotation');
    const includeItem = (box: Box) => {
      const painted = child.kind === 'Opaque' ? placeholderBounds(box) : box;
      include(transformedBounds(painted, rotationAboutCentre(box, rotation)));
    };
    includeItem(box);
    if (child.kind === 'WidgetItem' && child.props.AutoSize === true) {
      const widget = widgetFile(child, assets);
      const size = widget === undefined ? null : baseSize(widget.dashboard);
      if (size !== null) includeItem({ ...box, ...size });
    }
  }
  return bounds;
}

function takeCopyVisits(budget: CopyBudget, visits: number, warnings: string[]): boolean {
  if (budget.remaining >= visits) {
    budget.remaining -= visits;
    return true;
  }
  if (budget.remaining >= 0) {
    warnings.push(
      `Layer copies exceed the editor's ${String(MAX_COPY_VISITS)} draw-visit limit; remaining copies are skipped.`,
    );
    budget.remaining = -1;
  }
  return false;
}

function layerRepetitions(layer: Layer, label: string, warnings: string[]) {
  const { props } = layer;
  const repetitions = effective(props, LAYER_DEFAULTS, 'Repetitions');
  const left = effective(props, LAYER_DEFAULTS, 'RepeatLeftOffset');
  const top = effective(props, LAYER_DEFAULTS, 'RepeatTopOffset');
  const capped = Math.min(repetitions, MAX_LAYER_REPETITIONS);
  const invalid = ['Repetitions', 'RepeatLeftOffset', 'RepeatTopOffset'].filter((key) => {
    if (props[INVALID_VALUES]?.some((entry) => entry.key === key) && !(key in props)) return true;
    if (key === 'Repetitions') {
      return !Number.isFinite(repetitions) || (repetitions > -1 && !Number.isInteger(repetitions));
    }
    const offset = key === 'RepeatLeftOffset' ? left : top;
    return !Number.isFinite(offset) || (capped > 0 && !Number.isFinite(capped * offset));
  });
  if (invalid.length > 0) {
    const hidden = Number.isFinite(repetitions) && repetitions <= -1;
    warnings.push(
      `${label} has invalid ${invalid.join(', ')}; ${hidden ? 'the layer stays hidden' : 'only the original is drawn'}.`,
    );
    return { repetitions: hidden ? repetitions : 0, left: 0, top: 0 };
  }
  if (repetitions > capped) {
    warnings.push(
      `${label} has Repetitions ${String(repetitions)}; only ${String(capped)} extra copies are drawn (editor limit).`,
    );
  }
  return { repetitions: capped, left, top };
}

function rotateItem(ctx: RenderContext, box: Box, props: SharedProperties): void {
  const rotation = effective(props, ITEM_DEFAULTS, 'Rotation');
  if (rotation !== 0) {
    const m = rotationAboutCentre(box, rotation);
    ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
  }
}

function drawItemWithOpacity<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  box: Box,
  props: SharedProperties,
  opacity: number,
  assets: ScreenAssets<Bitmap>,
  paint: (target: ScreenContext<Bitmap>) => void,
  bounds = box,
): void {
  ctx.save();
  rotateItem(ctx, box, props);
  compositeOpacity(ctx, opacity, assets.createSurface, bounds, paint);
  ctx.restore();
}

function opacityFraction(props: SharedProperties): number {
  const opacity = effective(props, ITEM_DEFAULTS, 'Opacity');
  return Math.min(1, Math.max(0, opacity / 100));
}

function drawItem<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  item: Exclude<Item, Layer | WidgetItem>,
  path: string,
  box: Box,
  image: LoadedImage<Bitmap> | undefined,
  assets: ActiveAssets<Bitmap>,
  warnings: string[],
): void {
  const label = itemLabel(item);
  switch (item.kind) {
    case 'ImageItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {
        drawImageContent(ctx, base, box, item.props, image, label, warnings);
      });
      return;
    case 'GroupItem':
      drawGroup(ctx, base, item, path, box, assets, warnings);
      return;
    case 'TextItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {
        drawText(ctx, box, item.props, assets.fonts, label, warnings);
      });
      return;
    case 'RectangleItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {});
      return;
    case 'EllipseItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {
        drawEllipseContent(ctx, box, item.props, label, warnings);
      });
      return;
    case 'LinearGaugeItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {
        drawGaugeContent(ctx, box, item.props, assets.images, label, warnings);
      });
      return;
    case 'GradientItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {
        const error = drawGradientContent(ctx, box, item.props.Color);
        if (error !== null) {
          warnings.push(`${label} has an unsupported Color: ${error}.`);
          drawPlaceholder(ctx, base, box, item.kind);
        }
      });
      return;
    case 'Opaque':
      drawPlaceholder(ctx, base, box, typeName(item));
      return;
    default:
      // Fails to compile when the model gains a kind this switch does not draw.
      item satisfies never;
      return;
  }
}

function widgetFile<Bitmap>(item: WidgetItem, assets: ScreenAssets<Bitmap>) {
  const name = item.props.FileName;
  return name === undefined ? undefined : assets.widgets.get(name.toLowerCase());
}

function drawWidget<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  parentBase: Size,
  item: WidgetItem,
  path: string,
  written: Box,
  opacity: number,
  assets: ActiveAssets<Bitmap>,
  warnings: string[],
): void {
  const { FileName, InitialScreenIndex, AutoSize } = item.props;
  const label = itemLabel(item);
  const widget = widgetFile(item, assets);
  const missing = (reason: string) => {
    warnings.push(`${label}: ${reason}; a placeholder is drawn.`);
    drawItemWithOpacity(ctx, written, item.props, opacity, assets, (target) => {
      drawItemBox(target, written, item.props, label, warnings, () => {
        drawPlaceholder(target, parentBase, written, item.kind);
      });
    });
  };
  if (!FileName || widget === undefined) {
    missing(FileName ? `widget file "${FileName}" is missing` : 'no widget FileName');
    return;
  }
  const base = baseSize(widget.dashboard);
  if (base === null) {
    missing(`"${FileName}" has no valid BaseWidth and BaseHeight`);
    return;
  }
  const computed = assets.widgetScreens.get(path);
  const screenIndex = computed?.screenIndex ?? InitialScreenIndex;
  const screen = screenIndex === undefined ? undefined : widget.dashboard.Screens?.[screenIndex];
  if (screen === undefined) {
    missing(
      `InitialScreenIndex ${String(InitialScreenIndex ?? '(missing)')} does not select a screen in "${FileName}"`,
    );
    return;
  }
  if (assets.activeScreens.has(screen)) {
    missing(`widget cycle at "${FileName}" screen ${String(InitialScreenIndex)}`);
    return;
  }
  if (AutoSize === undefined) warnings.push(`${label} has no AutoSize; its written box is used.`);
  const box = AutoSize === true ? { ...written, ...base } : written;
  drawItemWithOpacity(ctx, box, item.props, opacity, assets, (target) => {
    drawItemBox(target, box, item.props, label, warnings, () => {
      const x = box.left + (box.width - base.width) / 2;
      target.transform(1, 0, 0, 1, x, box.top);
      target.beginPath();
      target.rect(0, 0, base.width, base.height);
      target.clip();
      assets.activeScreens.add(screen);
      drawScreenContents(
        target,
        base,
        widget.dashboard,
        computed?.screen ?? screen,
        `${path}/`,
        { ...assets, images: widget.images },
        warnings,
      );
      assets.activeScreens.delete(screen);
    });
  });
}

function drawGroup<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  group: GroupItem,
  path: string,
  box: Box,
  assets: ActiveAssets<Bitmap>,
  warnings: string[],
): void {
  const label = itemLabel(group);
  const children = group.props.Childrens ?? [];
  if (assets.inLayerCopy && !takeCopyVisits(assets.copyBudget, children.length, warnings)) return;
  const positioning = effective(group.props, GROUP_ITEM_DEFAULTS, 'ChildsPositioning');
  const boxes = children.map((child) => {
    if (skippedByLayout(child, assets.inLayerCopy)) return null;
    const own = ownBox(sharedProperties(child));
    return own.ok ? own.box : null;
  });
  const placed = layoutGroupChildren(group.props, box, boxes, label, warnings);
  if (positioning === 1 || positioning === 2) {
    for (const [index, child] of children.entries()) {
      if (boxes[index] === null && !skippedByLayout(child, assets.inLayerCopy)) {
        warnings.push(
          `${label} stacks its items, but ${itemLabel(child)} has no box and is left out, so its other items may be placed differently from SimHub.`,
        );
      }
    }
  }
  drawItemBox(ctx, box, group.props, label, warnings, () => {
    // Children's Left/Top are relative to the group.
    ctx.transform(1, 0, 0, 1, box.left, box.top);
    for (const [index, child] of children.entries()) {
      renderItem(
        ctx,
        base,
        child,
        `${path}.${String(index)}`,
        assets,
        warnings,
        placed[index] ?? undefined,
      );
      if (assets.inLayerCopy && assets.copyBudget.remaining < 0) break;
    }
  });
}

function skippedByLayout(child: Item, inLayerCopy: boolean): boolean {
  return (
    child.kind === 'Layer' ||
    (inLayerCopy && child.kind === 'WidgetItem') ||
    sharedProperties(child).Visible === false
  );
}
