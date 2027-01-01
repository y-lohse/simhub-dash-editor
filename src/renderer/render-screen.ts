import {
  type Dashboard,
  type Item,
  type Layer,
  type Screen,
  type WidgetItem,
} from '../model/dashboard';
import { effective, LAYER_DEFAULTS } from '../model/defaults';
import type { Group } from '../model/containers';
import { drawArcGaugeContent } from './arc-gauge-item';
import { buttonLook, drawButtonImage, lookOpacity } from './button-item';
import { composite, type Keep } from './composite';
import { cssColor } from './css-color';
import { drawEllipseContent } from './ellipse-item';
import {
  inflated,
  transformedBounds,
  unionBox,
  type Box,
  type Matrix,
  type Size,
} from './geometry';
import { drawGradientContent } from './gradient-item';
import { drawImageContent, shownImage } from './image-item';
import type { LoadedImage } from './images';
import { drawItemBox } from './item-box';
import {
  baseSize,
  blurRadius,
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
  widgetFile,
  type CopyBudget,
} from './item-placement';
import { itemLabel, sharedProperties, typeName } from './item-properties';
import { drawGaugeContent } from './linear-gauge-item';
import { keptPicture, startDrawing, type PictureMemory } from './picture-memory';
import { drawPlaceholder, placeholderBounds } from './placeholder';
import type { ImageDrawing, RenderContext } from './render-context';
import { drawText, type TextFonts } from './text-item';

export { baseSize, shownWidget } from './item-placement';

export interface RenderResult {
  /** Problems in the file that change what is drawn, for the user. */
  warnings: string[];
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
  /** The buttons showing their pressed look, by `pressedKey`; none in a still picture. */
  pressed?: ReadonlySet<string>;
  /** Whether what cannot be drawn is marked; only the preview pictures leave the marks out. */
  placeholders?: boolean;
  /** The blurred items of a screen that is drawn again and again; none for a single picture. */
  pictures?: PictureMemory<Bitmap>;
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

export interface ActiveAssets<Bitmap> extends ScreenAssets<Bitmap> {
  /** Canvas pixels per dashboard pixel. */
  scale: number;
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
  if (assets.pictures !== undefined) startDrawing(assets.pictures);
  ctx.clearRect(0, 0, base.width, base.height);
  fillBackground(ctx, base, dashboard.BackgroundColor, 'The dashboard', warnings);
  const layers = screenLayers(screen, assets, ctx.getTransform().a, copyWarnings);
  for (const [index, layer] of layers.entries()) {
    // The lowest is the screen itself when no layer is drawn under it:
    // docs/format/simhub-item-model.md, "Overlay and layer screens", backgrounds.
    const ownBackground = index === 0 && assets.layerScreens.below.length === 0;
    drawScreenLayer(ctx, base, layer.screen, ownBackground, '', layer.assets, warnings);
  }
  const originalWarnings = new Set(warnings);
  for (const warning of new Set(copyWarnings)) {
    if (!originalWarnings.has(warning)) warnings.push(warning);
  }
  return { warnings };
}

/** The screen and the layer screens drawn with it, the lowest first, with what each is drawn with. */
export function screenLayers<Bitmap>(
  screen: Screen,
  assets: ScreenAssets<Bitmap>,
  scale: number,
  copyWarnings: string[],
): { screen: Screen; assets: ActiveAssets<Bitmap> }[] {
  const { below, above } = assets.layerScreens;
  const main = { screen, widgetScreens: assets.widgetScreens, layerCopies: assets.layerCopies };
  return [...below, main, ...above].map((layer) => ({
    screen: layer.screen,
    assets: {
      ...assets,
      scale,
      widgetScreens: layer.widgetScreens,
      layerCopies: layer.layerCopies,
      activeScreens: new Set([layer.screen]),
      inLayerCopy: false,
      copyBudget: newCopyBudget(),
      copyWarnings,
    },
  }));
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
    drawBackgroundImage(ctx, base, screen.Background, assets.images, warnings);
  }
  for (const [index, item] of (screen.Items ?? []).entries()) {
    renderItem(ctx, base, item, `${pathPrefix}${String(index)}`, assets, warnings);
  }
}

/** docs/format/simhub-item-model.md, "Drawing": the screen's `Background`. */
function drawBackgroundImage<Bitmap>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  name: string | undefined,
  images: ScreenAssets<Bitmap>['images'],
  warnings: string[],
): void {
  if (name === undefined || name === '') return;
  const image = images.get(name);
  if (image !== undefined) ctx.drawImage(image.bitmap, 0, 0, base.width, base.height);
  else if (name !== 'None') {
    warnings.push(
      `The screen's background image "${name}" (Background) is not loaded (see the dashboard's warnings); it is not drawn.`,
    );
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
export function renderItem<Bitmap extends Size>(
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
  if (blurRadius(item) > drawnBlurRadius(item)) {
    const kind = item.kind === 'Layer' ? 'layers' : 'groups';
    warnings.push(`${itemLabel(item)} has a blur (BlurRadius), which is not drawn on ${kind}.`);
  }
  if (item.kind === 'Layer') {
    renderLayer(ctx, base, item, path, opacity, assets, warnings);
    return;
  }

  const own = itemBox(item, placed, assets.images, warnings);
  if (!own.ok) {
    warnings.push(`${itemLabel(item)} is not drawn: it has no ${own.missing.join(', ')}.`);
    return;
  }
  const { box } = own;

  if (item.kind === 'WidgetItem') {
    drawWidget(ctx, base, item, path, box, opacity, assets, warnings);
    return;
  }
  drawItemWithEffects(
    ctx,
    box,
    item,
    opacity,
    assets,
    warnings,
    (target) => {
      drawItem(target, base, item, path, box, assets, warnings);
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
  const repeated = layerRepetitions(layer, label, warnings);
  if (repeated.repetitions < 0) return;
  const rotation = effective(layer.props, LAYER_DEFAULTS, 'Rotation');
  if (rotation !== 0) {
    warnings.push(`${label} has Rotation ${String(rotation)}, which SimHub ignores on layers.`);
  }

  const own = layer.props.Childrens ?? [];
  if (own.length === 0) return;
  const copyAssets = { ...assets, inLayerCopy: true };
  for (let i = 0; i <= repeated.repetitions; i++) {
    const active = i === 0 ? assets : copyAssets;
    const visitWarnings = i === 0 ? warnings : assets.copyWarnings;
    if (i > 0 && !takeCopyVisits(active.copyBudget, 1, visitWarnings)) break;
    const { children, copyPath } = layerCopy(layer, path, i, assets.layerCopies);
    const bounds = opacity === 1 ? null : layerChildrenBounds(children, copyPath, assets);
    ctx.save();
    if (i > 0) transform(ctx, copyOffset(repeated, i));
    const paint = (target: ScreenContext<Bitmap>) => {
      for (const [index, child] of children.entries()) {
        renderItem(target, base, child, `${copyPath}.${String(index)}`, active, visitWarnings);
        if (active.inLayerCopy && active.copyBudget.remaining < 0) break;
      }
    };
    composite(ctx, { opacity, blur: 0 }, assets.createSurface, bounds, paint, () => null);
    ctx.restore();
  }
}

function layerChildrenBounds<Bitmap extends Size>(
  children: readonly Item[],
  path: string,
  assets: ScreenAssets<Bitmap>,
): Box | null {
  return children.reduce<Box | null>(
    (bounds, child, index) =>
      unionBox(bounds, itemBounds(child, `${path}.${String(index)}`, assets)),
    null,
  );
}

/** The box around all that is drawn of an item outside groups, in its container's coordinates. */
export function itemBounds<Bitmap extends Size>(
  item: Item,
  path: string,
  assets: ScreenAssets<Bitmap>,
): Box | null {
  let bounds: Box | null = null;
  const include = (box: Box) => {
    if (!Object.values(box).every(Number.isFinite)) return;
    bounds = unionBox(bounds, box);
  };
  const props = sharedProperties(item);
  if (props.Visible === false || opacityFraction(props) === 0) return null;
  if (item.kind === 'Layer') {
    const repeated = layerRepetitions(item, itemLabel(item), []);
    const { repetitions } = repeated;
    if (repetitions < 0) return null;
    const box = layerChildrenBounds(item.props.Childrens ?? [], path, assets);
    if (box !== null) {
      // Copies drawing the layer's own children are translations along the same vector; the
      // endpoints bound them.
      include(box);
      include(transformedBounds(box, copyOffset(repeated, repetitions)));
    }
    for (let copy = 1; copy <= repetitions; copy++) {
      const { children: copied, copyPath } = layerCopy(item, path, copy, assets.layerCopies);
      if (copied === item.props.Childrens) continue;
      const copyBox = layerChildrenBounds(copied, copyPath, assets);
      if (copyBox !== null) include(transformedBounds(copyBox, copyOffset(repeated, copy)));
    }
    return bounds;
  }
  const own = itemBox(item, undefined, assets.images, []);
  if (!own.ok) return null;
  const { box } = own;
  const includeItem = (box: Box) => {
    const painted = item.kind === 'Opaque' ? placeholderBounds(box) : box;
    const drawn = transformedBounds(painted, itemTransform(props, box));
    include(inflated(drawn, drawnBlurRadius(item)));
  };
  includeItem(box);
  if (item.kind === 'WidgetItem' && item.props.AutoSize === true) {
    const widget = widgetFile(item, assets.widgets);
    const size = widget === undefined ? null : baseSize(widget.dashboard);
    if (size !== null) includeItem({ ...box, ...size });
  }
  return bounds;
}

function transform(ctx: RenderContext, { a, b, c, d, e, f }: Matrix): void {
  ctx.transform(a, b, c, d, e, f);
}

function drawItemWithEffects<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  box: Box,
  item: Item,
  opacity: number,
  assets: ActiveAssets<Bitmap>,
  warnings: string[],
  paint: (target: ScreenContext<Bitmap>) => void,
  bounds = box,
): void {
  const blur = drawnBlurRadius(item) * assets.scale;
  const { pictures, fonts, images } = assets;
  // What a button or a widget holds can change without the item itself.
  const remembered =
    item.kind === 'ButtonItem' || item.kind === 'WidgetItem' ? undefined : pictures;
  const keep: Keep<Bitmap> = (place, draw) => {
    if (remembered === undefined) return null;
    const { left, top, width, height } = box;
    const key = [...place, left, top, width, height, fonts, images];
    return keptPicture(remembered, item, key, warnings, draw);
  };
  ctx.save();
  transform(ctx, itemTransform(sharedProperties(item), box));
  composite(ctx, { opacity, blur }, assets.createSurface, bounds, paint, keep);
  ctx.restore();
}

function placeholderFor<Bitmap>({ placeholders }: ScreenAssets<Bitmap>): typeof drawPlaceholder {
  return placeholders === false ? () => undefined : drawPlaceholder;
}

function drawItem<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  item: Exclude<Item, Layer | WidgetItem>,
  path: string,
  box: Box,
  assets: ActiveAssets<Bitmap>,
  warnings: string[],
): void {
  const label = itemLabel(item);
  const mark = placeholderFor(assets);
  switch (item.kind) {
    case 'ImageItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {
        const image = shownImage(item.props, assets.images);
        drawImageContent(ctx, base, box, item.props, image, mark, label, warnings);
      });
      return;
    case 'GroupItem':
      drawGroup(ctx, base, item, path, box, assets, warnings, 1, () => {});
      return;
    case 'ButtonItem': {
      const look = buttonLook(item, path, assets.pressed);
      const opacity = lookOpacity(item.props, look);
      drawGroup(ctx, base, item, path, box, assets, warnings, opacity, (target) => {
        drawButtonImage(target, base, box, item.props, look, assets.images, mark, label, warnings);
      });
      return;
    }
    case 'TextItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {
        drawText(ctx, box, item.props, assets, label, warnings);
      });
      return;
    case 'RectangleItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {});
      return;
    case 'EllipseItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {
        drawEllipseContent(ctx, box, item.props, assets.images, label, warnings);
      });
      return;
    case 'ArcGaugeItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {
        drawArcGaugeContent(ctx, box, item.props, label, warnings);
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
          mark(ctx, base, box, item.kind);
        }
      });
      return;
    case 'Opaque':
      mark(ctx, base, box, typeName(item));
      return;
    default:
      // Fails to compile when the model gains a kind this switch does not draw.
      item satisfies never;
      return;
  }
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
  const label = itemLabel(item);
  const shown = shownWidget(item, path, assets, assets.activeScreens);
  if (!shown.ok) {
    warnings.push(`${label}: ${shown.reason}; a placeholder is drawn.`);
    drawItemWithEffects(ctx, written, item, opacity, assets, warnings, (target) => {
      drawItemBox(target, written, item.props, label, warnings, () => {
        placeholderFor(assets)(target, parentBase, written, item.kind);
      });
    });
    return;
  }
  const { widget, base, screen, computed } = shown;
  if (item.props.AutoSize === undefined) {
    warnings.push(`${label} has no AutoSize; its written box is used.`);
  }
  const box = widgetBox(item, written, base);
  drawItemWithEffects(ctx, box, item, opacity, assets, warnings, (target) => {
    drawItemBox(target, box, item.props, label, warnings, () => {
      transform(target, widgetContents(box, base));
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
  group: Group,
  path: string,
  box: Box,
  assets: ActiveAssets<Bitmap>,
  warnings: string[],
  /** Of what is inside the background and border, faded as one picture. */
  opacity: number,
  /** What the item draws of its own, under its items. */
  drawUnder: (target: ScreenContext<Bitmap>) => void,
): void {
  const children = group.props.Childrens ?? [];
  if (assets.inLayerCopy && !takeCopyVisits(assets.copyBudget, children.length, warnings)) return;
  const placed = groupChildBoxes(group, box, assets.inLayerCopy, warnings);
  drawItemBox(ctx, box, group.props, itemLabel(group), warnings, () => {
    const inside = (target: ScreenContext<Bitmap>) => {
      drawUnder(target);
      transform(target, groupContents(box));
      for (const [index, child] of children.entries()) {
        renderItem(
          target,
          base,
          child,
          `${path}.${String(index)}`,
          assets,
          warnings,
          placed[index],
        );
        if (assets.inLayerCopy && assets.copyBudget.remaining < 0) break;
      }
    };
    composite(ctx, { opacity, blur: 0 }, assets.createSurface, box, inside, () => null);
  });
}
