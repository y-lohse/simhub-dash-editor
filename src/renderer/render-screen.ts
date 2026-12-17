import { parseColor } from '../model/color';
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
  BORDER_STYLE_DEFAULTS,
  DRAWABLE_ITEM_DEFAULTS,
  effective,
  GROUP_ITEM_DEFAULTS,
  ITEM_DEFAULTS,
  LAYER_DEFAULTS,
} from '../model/defaults';
import { cssColor } from './css-color';
import { drawEllipseContent } from './ellipse-item';
import { rotationAboutCentre, type Box, type Size } from './geometry';
import { drawGradientContent } from './gradient-item';
import { layoutGroupChildren } from './group-layout';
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
import { drawPlaceholder } from './placeholder';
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
export type ScreenContext<Bitmap> = RenderContext & ImageDrawing<Bitmap>;

/** What a screen is drawn with, loaded beforehand: fonts (`loadFonts`) and images (`loadImages`). */
export interface ScreenAssets<Bitmap> {
  fonts: TextFonts;
  images: ReadonlyMap<string, LoadedImage<Bitmap>>;
  widgets: {
    files: ReadonlyMap<string, WidgetAssets<Bitmap>>;
    createSurface(width: number, height: number): { ctx: ScreenContext<Bitmap>; bitmap: Bitmap };
  };
}

export interface WidgetAssets<Bitmap> {
  dashboard: Dashboard;
  images: ScreenAssets<Bitmap>['images'];
}

const MAX_LAYER_REPETITIONS = 256;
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
  drawScreenContents(
    ctx,
    base,
    dashboard,
    screen,
    {
      ...assets,
      activeScreens: new Set([screen]),
      inLayerCopy: false,
      copyBudget: { remaining: MAX_COPY_VISITS },
      copyWarnings,
    },
    warnings,
  );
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
  assets: ActiveAssets<Bitmap>,
  warnings: string[],
): void {
  fillBackground(ctx, base, dashboard.BackgroundColor, 'The dashboard', warnings);
  fillBackground(ctx, base, screen.BackgroundColor, 'The screen', warnings);
  if (screen.Background !== undefined && screen.Background !== '') {
    warnings.push(
      `The screen's background image "${screen.Background}" (Background) is not drawn yet.`,
    );
  }
  for (const item of screen.Items ?? []) {
    renderItem(ctx, base, item, assets, warnings);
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
 * Draws `item` and returns how many separately blended parts it drew, for the opacity warnings.
 * `placed` is the box a parent GroupItem's layout gives the item, instead of its own.
 */
function renderItem<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  item: Item,
  assets: ActiveAssets<Bitmap>,
  warnings: string[],
  placed?: Box,
): number {
  if (assets.inLayerCopy && !takeCopyVisits(assets.copyBudget, 1, warnings)) return 0;
  const props = sharedProperties(item);
  if (props.Visible === false) return 0;
  if (assets.inLayerCopy && item.kind === 'WidgetItem') {
    warnings.push(`${itemLabel(item)} is not drawn in extra layer copies.`);
    return 0;
  }
  if (props.Visible === undefined) {
    warnings.push(`${itemLabel(item)} has no Visible; it is drawn as visible.`);
  }
  if (item.kind === 'Layer') {
    return renderLayer(ctx, base, item, assets, warnings);
  }

  let written = placed;
  if (written === undefined) {
    const own = ownBox(
      item.kind === 'WidgetItem' && item.props.AutoSize === true
        ? { ...props, Width: props.Width ?? 0, Height: props.Height ?? 0 }
        : props,
    );
    if (!own.ok) {
      warnings.push(`${itemLabel(item)} is not drawn: it has no ${own.missing.join(', ')}.`);
      return 0;
    }
    written = own.box;
  }
  const image = item.kind === 'ImageItem' ? shownImage(item.props, assets.images) : undefined;
  const box =
    item.kind === 'ImageItem'
      ? imageItemBox(item.props, written, image, itemLabel(item), warnings)
      : written;

  ctx.save();
  ctx.globalAlpha *= opacityFraction(props);
  if (item.kind !== 'WidgetItem') rotateItem(ctx, box, props);
  const drawn = drawItem(ctx, base, item, box, image, assets, warnings);
  ctx.restore();
  return drawn;
}

function renderLayer<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  layer: Layer,
  assets: ActiveAssets<Bitmap>,
  warnings: string[],
): number {
  const label = itemLabel(layer);
  const { repetitions, left, top } = layerRepetitions(layer, label, warnings);
  if (repetitions < 0) return 0;
  const rotation = effective(layer.props, LAYER_DEFAULTS, 'Rotation');
  if (rotation !== 0) {
    warnings.push(`${label} has Rotation ${String(rotation)}, which SimHub ignores on layers.`);
  }
  const opacity = opacityFraction(layer.props);

  const children = layer.props.Childrens ?? [];
  if (children.length === 0) return 0;
  const copyAssets = { ...assets, inLayerCopy: true };
  let drawn = 0;
  for (let i = 0; i <= repetitions; i++) {
    const active = i === 0 ? assets : copyAssets;
    const visitWarnings = i === 0 ? warnings : assets.copyWarnings;
    if (i > 0 && !takeCopyVisits(active.copyBudget, 1, visitWarnings)) break;
    ctx.save();
    ctx.globalAlpha *= opacity;
    if (i > 0) ctx.transform(1, 0, 0, 1, i * left, i * top);
    for (const child of children) {
      drawn += renderItem(ctx, base, child, active, visitWarnings);
      if (active.inLayerCopy && active.copyBudget.remaining < 0) break;
    }
    ctx.restore();
  }

  if (opacity > 0 && opacity < 1 && drawn >= 2) {
    warnings.push(
      `${label}: its Opacity is applied to each of its items, so where they overlap they show through each other, unlike in SimHub.`,
    );
  }
  return drawn;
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

function opacityFraction(props: SharedProperties): number {
  const opacity = effective(props, ITEM_DEFAULTS, 'Opacity');
  return Math.min(1, Math.max(0, opacity / 100));
}

/** Returns how many separately blended parts it drew (see renderItem). */
function drawItem<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  item: Exclude<Item, Layer>,
  box: Box,
  image: LoadedImage<Bitmap> | undefined,
  assets: ActiveAssets<Bitmap>,
  warnings: string[],
): number {
  const label = itemLabel(item);
  switch (item.kind) {
    case 'ImageItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {
        drawImageContent(ctx, base, box, item.props, image, label, warnings);
      });
      return 1;
    case 'GroupItem':
      return drawGroup(ctx, base, item, box, assets, warnings);
    case 'TextItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {
        drawText(ctx, box, item.props, assets.fonts, label, warnings);
      });
      return 1;
    case 'RectangleItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {});
      return 1;
    case 'EllipseItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {
        drawEllipseContent(ctx, box, item.props, label, warnings);
      });
      return 1;
    case 'LinearGaugeItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {
        drawGaugeContent(ctx, box, item.props, assets.images, label, warnings);
      });
      return 1;
    case 'WidgetItem':
      drawWidget(ctx, base, item, box, assets, warnings);
      return 1;
    case 'GradientItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {
        const error = drawGradientContent(ctx, box, item.props.Color);
        if (error !== null) {
          warnings.push(`${label} has an unsupported Color: ${error}.`);
          drawPlaceholder(ctx, base, box, item.kind);
        }
      });
      return 1;
    case 'Opaque':
      drawPlaceholder(ctx, base, box, typeName(item));
      return 1;
    default:
      // Fails to compile when the model gains a kind this switch does not draw.
      item satisfies never;
      return 0;
  }
}

function drawWidget<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  parentBase: Size,
  item: WidgetItem,
  written: Box,
  assets: ActiveAssets<Bitmap>,
  warnings: string[],
): void {
  const { FileName, InitialScreenIndex, AutoSize } = item.props;
  const label = itemLabel(item);
  const widgets = assets.widgets;
  const widget = FileName === undefined ? undefined : widgets.files.get(FileName.toLowerCase());
  const missing = (reason: string) => {
    warnings.push(`${label}: ${reason}; a placeholder is drawn.`);
    rotateItem(ctx, written, item.props);
    drawItemBox(ctx, written, item.props, label, warnings, () => {
      drawPlaceholder(ctx, parentBase, written, item.kind);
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
  const screen =
    InitialScreenIndex === undefined ? undefined : widget.dashboard.Screens?.[InitialScreenIndex];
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
  rotateItem(ctx, box, item.props);

  const paint = (target: ScreenContext<Bitmap>, area: Box) => {
    drawItemBox(target, area, item.props, label, warnings, () => {
      const x = area.left + (area.width - base.width) / 2;
      target.transform(1, 0, 0, 1, x, area.top);
      target.beginPath();
      target.rect(0, 0, base.width, base.height);
      target.clip();
      assets.activeScreens.add(screen);
      drawScreenContents(
        target,
        base,
        widget.dashboard,
        screen,
        { ...assets, images: widget.images },
        warnings,
      );
      assets.activeScreens.delete(screen);
    });
  };
  if (ctx.globalAlpha > 0 && ctx.globalAlpha < 1 && box.width > 0 && box.height > 0) {
    const { a, b, c, d } = ctx.getTransform();
    const scaleX = Math.hypot(a, b);
    const scaleY = Math.hypot(c, d);
    const width = Math.ceil(box.width * scaleX);
    const height = Math.ceil(box.height * scaleY);
    const surface = widgets.createSurface(width, height);
    surface.ctx.transform(scaleX, 0, 0, scaleY, 0, 0);
    paint(surface.ctx, { ...box, left: 0, top: 0 });
    ctx.drawImage(surface.bitmap, box.left, box.top, width / scaleX, height / scaleY);
  } else {
    paint(ctx, box);
  }
}

function drawGroup<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  group: GroupItem,
  box: Box,
  assets: ActiveAssets<Bitmap>,
  warnings: string[],
): number {
  const label = itemLabel(group);
  const children = group.props.Childrens ?? [];
  if (assets.inLayerCopy && !takeCopyVisits(assets.copyBudget, children.length, warnings)) return 0;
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
  let drawn = 0;
  drawItemBox(ctx, box, group.props, label, warnings, () => {
    // Children's Left/Top are relative to the group.
    ctx.transform(1, 0, 0, 1, box.left, box.top);
    for (const [index, child] of children.entries()) {
      drawn += renderItem(ctx, base, child, assets, warnings, placed[index] ?? undefined);
      if (assets.inLayerCopy && assets.copyBudget.remaining < 0) break;
    }
  });

  const parts = drawn + (paintsBox(group) ? 1 : 0);
  const opacity = opacityFraction(group.props);
  if (opacity > 0 && opacity < 1 && parts >= 2) {
    warnings.push(
      `${label}: its Opacity is applied to its background, border and each of its items separately, so where they overlap they show through each other, unlike in SimHub.`,
    );
  }
  return Math.max(1, parts);
}

function skippedByLayout(child: Item, inLayerCopy: boolean): boolean {
  return (
    child.kind === 'Layer' ||
    (inLayerCopy && child.kind === 'WidgetItem') ||
    sharedProperties(child).Visible === false
  );
}

/** Whether the group's own background or border can show. */
function paintsBox(group: GroupItem): boolean {
  const background = parseColor(effective(group.props, DRAWABLE_ITEM_DEFAULTS, 'BackgroundColor'));
  if (background !== null && background.a > 0) return true;
  const style = group.props.BorderStyle ?? {};
  return (['BorderLeft', 'BorderTop', 'BorderRight', 'BorderBottom'] as const).some(
    (key) => effective(style, BORDER_STYLE_DEFAULTS, key) > 0,
  );
}
