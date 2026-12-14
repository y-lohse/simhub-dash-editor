import type { Dashboard, Item, Layer, Screen } from '../model/dashboard';
import { effective, ITEM_DEFAULTS, LAYER_DEFAULTS } from '../model/defaults';
import { cssColor } from './css-color';
import { rotationAboutCentre, type Box, type Size } from './geometry';
import { drawItemBox } from './item-box';
import {
  itemLabel,
  ownBox,
  sharedProperties,
  typeName,
  type SharedProperties,
} from './item-properties';
import { drawPlaceholder } from './placeholder';
import type { RenderContext } from './render-context';
import { drawText, type TextFonts } from './text-item';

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

/**
 * Draws one screen of `dashboard`. `ctx` must map one unit to one base pixel, with the base area
 * (`base`) at the origin, and `fonts` must already be loaded. Bindings are not evaluated: every
 * property uses its literal value.
 */
export function renderScreen(
  ctx: RenderContext,
  base: Size,
  dashboard: Dashboard,
  screen: Screen,
  fonts: TextFonts,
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
    renderItem(ctx, base, item, fonts, warnings);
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

function renderItem(
  ctx: RenderContext,
  base: Size,
  item: Item,
  fonts: TextFonts,
  warnings: string[],
): number {
  const props = sharedProperties(item);
  if (props.Visible === false) return 0;
  if (props.Visible === undefined) {
    warnings.push(`${itemLabel(item)} has no Visible; it is drawn as visible.`);
  }
  if (item.kind === 'Layer') {
    return renderLayer(ctx, base, item, fonts, warnings);
  }

  const box = ownBox(props);
  if (!box.ok) {
    warnings.push(`${itemLabel(item)} is not drawn: it has no ${box.missing.join(', ')}.`);
    return 0;
  }

  ctx.save();
  ctx.globalAlpha *= opacityFraction(props);
  const rotation = effective(props, ITEM_DEFAULTS, 'Rotation');
  if (rotation !== 0) {
    const m = rotationAboutCentre(box.box, rotation);
    ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
  }
  drawItem(ctx, base, item, box.box, fonts, warnings);
  ctx.restore();
  return 1;
}

function renderLayer(
  ctx: RenderContext,
  base: Size,
  layer: Layer,
  fonts: TextFonts,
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
    drawn += renderItem(ctx, base, child, fonts, warnings);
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

function drawItem(
  ctx: RenderContext,
  base: Size,
  item: Exclude<Item, Layer>,
  box: Box,
  fonts: TextFonts,
  warnings: string[],
): void {
  const label = itemLabel(item);
  switch (item.kind) {
    case 'TextItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {
        drawText(ctx, box, item.props, fonts, label, warnings);
      });
      return;
    case 'RectangleItem':
    case 'EllipseItem':
    case 'ImageItem':
    case 'GroupItem':
    case 'GradientItem':
    case 'LinearGaugeItem':
    case 'WidgetItem':
      drawItemBox(ctx, box, item.props, label, warnings, () => {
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
