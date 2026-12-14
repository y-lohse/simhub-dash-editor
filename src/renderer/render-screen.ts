import type { Dashboard, Item, Layer, Screen } from '../model/dashboard';
import { effective, ITEM_DEFAULTS, LAYER_DEFAULTS } from '../model/defaults';
import { cssColor } from './css-color';
import { rotationAboutCentre, type Box, type Size } from './geometry';
import { drawImageContent, imageItemBox, shownImage } from './image-item';
import type { LoadedImage } from './images';
import { drawItemBox } from './item-box';
import {
  itemLabel,
  ownBox,
  sharedProperties,
  typeName,
  type SharedProperties,
} from './item-properties';
import { drawPlaceholder } from './placeholder';
import type { ImageDrawing, RenderContext } from './render-context';

export interface RenderResult {
  /** Problems in the file that change what is drawn, for the user. */
  warnings: string[];
}

/** The dashboard's `BaseWidth` × `BaseHeight`; null when either is missing or not positive. */
export function baseSize(dashboard: Dashboard): Size | null {
  const { BaseWidth, BaseHeight } = dashboard;
  if (BaseWidth === undefined || BaseHeight === undefined) return null;
  if (BaseWidth <= 0 || BaseHeight <= 0) return null;
  return { width: BaseWidth, height: BaseHeight };
}

/** The context `renderScreen` draws on, with `Bitmap` the type of the decoded images. */
export type ScreenContext<Bitmap> = RenderContext & ImageDrawing<Bitmap>;

/**
 * Draws one screen of `dashboard`. `ctx` must map one unit to one base pixel, with the base area
 * (`base`) at the origin. `images` are the dashboard's decoded images (`loadImages`). Bindings are
 * not evaluated: every property uses its literal value.
 */
export function renderScreen<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  dashboard: Dashboard,
  screen: Screen,
  images: ReadonlyMap<string, LoadedImage<Bitmap>>,
): RenderResult {
  const warnings: string[] = [];
  ctx.clearRect(0, 0, base.width, base.height);
  fillBackground(ctx, base, dashboard.BackgroundColor, 'The dashboard', warnings);
  fillBackground(ctx, base, screen.BackgroundColor, 'The screen', warnings);
  if (screen.Background !== undefined && screen.Background !== '') {
    warnings.push(
      `The screen's background image "${screen.Background}" (Background) is not drawn yet.`,
    );
  }
  for (const item of screen.Items ?? []) {
    renderItem(ctx, base, item, images, warnings);
  }
  return { warnings };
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

function renderItem<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  item: Item,
  images: ReadonlyMap<string, LoadedImage<Bitmap>>,
  warnings: string[],
): number {
  const props = sharedProperties(item);
  if (props.Visible === false) return 0;
  if (props.Visible === undefined) {
    warnings.push(`${itemLabel(item)} has no Visible; it is drawn as visible.`);
  }
  if (item.kind === 'Layer') {
    return renderLayer(ctx, base, item, images, warnings);
  }

  const written = ownBox(props);
  if (!written.ok) {
    warnings.push(`${itemLabel(item)} is not drawn: it has no ${written.missing.join(', ')}.`);
    return 0;
  }
  const box =
    item.kind === 'ImageItem'
      ? imageItemBox(
          item.props,
          written.box,
          shownImage(item.props, images),
          itemLabel(item),
          warnings,
        )
      : written.box;

  ctx.save();
  ctx.globalAlpha *= opacityFraction(props);
  const rotation = effective(props, ITEM_DEFAULTS, 'Rotation');
  if (rotation !== 0) {
    const m = rotationAboutCentre(box, rotation);
    ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
  }
  drawItem(ctx, base, item, box, images, warnings);
  ctx.restore();
  return 1;
}

function renderLayer<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  layer: Layer,
  images: ReadonlyMap<string, LoadedImage<Bitmap>>,
  warnings: string[],
): number {
  const label = itemLabel(layer);
  const repetitions = effective(layer.props, LAYER_DEFAULTS, 'Repetitions');
  if (repetitions !== 0) {
    warnings.push(
      `${label} has Repetitions ${String(repetitions)}; its copies are not drawn yet, only its items once.`,
    );
  }
  const rotation = effective(layer.props, LAYER_DEFAULTS, 'Rotation');
  if (rotation !== 0) {
    warnings.push(`${label} has Rotation ${String(rotation)}, which SimHub ignores on layers.`);
  }
  const opacity = opacityFraction(layer.props);

  ctx.save();
  ctx.globalAlpha *= opacity;
  let drawn = 0;
  for (const child of layer.props.Childrens ?? []) {
    drawn += renderItem(ctx, base, child, images, warnings);
  }
  ctx.restore();

  if (opacity > 0 && opacity < 1 && drawn >= 2) {
    warnings.push(
      `${label}: its Opacity is applied to each of its items, so where they overlap they show through each other, unlike in SimHub.`,
    );
  }
  return drawn;
}

function opacityFraction(props: SharedProperties): number {
  const opacity = effective(props, ITEM_DEFAULTS, 'Opacity');
  return Math.min(1, Math.max(0, opacity / 100));
}

function drawItem<Bitmap extends Size>(
  ctx: ScreenContext<Bitmap>,
  base: Size,
  item: Exclude<Item, Layer>,
  box: Box,
  images: ReadonlyMap<string, LoadedImage<Bitmap>>,
  warnings: string[],
): void {
  switch (item.kind) {
    case 'ImageItem': {
      const label = itemLabel(item);
      drawItemBox(ctx, box, item.props, label, warnings, () => {
        const image = shownImage(item.props, images);
        drawImageContent(ctx, base, box, item.props, image, label, warnings);
      });
      return;
    }
    case 'TextItem':
    case 'RectangleItem':
    case 'EllipseItem':
    case 'GroupItem':
    case 'GradientItem':
    case 'LinearGaugeItem':
    case 'WidgetItem':
      drawItemBox(ctx, box, item.props, itemLabel(item), warnings, () => {
        drawPlaceholder(ctx, base, box, typeName(item));
      });
      return;
    case 'Opaque':
      drawPlaceholder(ctx, base, box, typeName(item));
      return;
    default:
      // Fails to compile when the model gains a kind this switch does not draw.
      item satisfies never;
  }
}
