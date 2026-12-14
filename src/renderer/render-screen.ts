import type { Dashboard, Item, Screen } from '../model/dashboard';
import { effective, ITEM_DEFAULTS } from '../model/defaults';
import { cssColor } from './css-color';
import { rotationAboutCentre, unionBox, type Box, type Size } from './geometry';
import { itemLabel, ownBox, sharedProperties, typeName } from './item-properties';
import { drawItemBox } from './item-box';
import { drawPlaceholder } from './placeholder';
import type { RenderContext } from './render-context';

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
 * (`base`) at the origin. Bindings are not evaluated: every property uses its literal value.
 */
export function renderScreen(
  ctx: RenderContext,
  base: Size,
  dashboard: Dashboard,
  screen: Screen,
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
    renderItem(ctx, base, item, warnings);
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

function renderItem(ctx: RenderContext, base: Size, item: Item, warnings: string[]): void {
  const props = sharedProperties(item);
  if (props.Visible === false) return;
  if (props.Visible === undefined) {
    warnings.push(`${itemLabel(item)} has no Visible; it is drawn as visible.`);
  }

  const box = itemBox(item);
  if (!box.ok) {
    warnings.push(`${itemLabel(item)} is not drawn: it has no ${box.missing.join(', ')}.`);
    return;
  }
  if (box.box === null) return;

  ctx.save();
  const opacity = effective(props, ITEM_DEFAULTS, 'Opacity');
  ctx.globalAlpha *= Math.min(1, Math.max(0, opacity / 100));
  const rotation = effective(props, ITEM_DEFAULTS, 'Rotation');
  if (rotation !== 0) {
    if (item.kind === 'Layer') {
      warnings.push(`${itemLabel(item)}: Rotation is not applied yet (a layer has no box).`);
    } else {
      const m = rotationAboutCentre(box.box, rotation);
      ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    }
  }
  drawItem(ctx, base, item, box.box, warnings);
  ctx.restore();
}

/**
 * The box an item is drawn in. A Layer has none in the file; its placeholder covers its visible
 * children. `box: null` means there is nothing to draw (a layer without visible children).
 */
function itemBox(item: Item): { ok: true; box: Box | null } | { ok: false; missing: string[] } {
  if (item.kind === 'Layer') {
    const boxes: Box[] = [];
    for (const child of item.props.Childrens ?? []) {
      if (sharedProperties(child).Visible === false) continue;
      const childBox = itemBox(child);
      if (childBox.ok && childBox.box !== null) boxes.push(childBox.box);
    }
    return { ok: true, box: unionBox(boxes) };
  }
  return ownBox(sharedProperties(item));
}

function drawItem(ctx: RenderContext, base: Size, item: Item, box: Box, warnings: string[]): void {
  switch (item.kind) {
    case 'TextItem':
    case 'RectangleItem':
    case 'EllipseItem':
    case 'ImageItem':
    case 'GroupItem':
    case 'GradientItem':
    case 'LinearGaugeItem':
    case 'WidgetItem':
      drawItemBox(ctx, box, item.props, itemLabel(item), warnings, () => {
        drawPlaceholder(ctx, base, box, typeName(item));
      });
      return;
    case 'Layer':
    case 'Opaque':
      drawPlaceholder(ctx, base, box, typeName(item));
      return;
    default:
      // Fails to compile when the model gains a kind this switch does not draw.
      item satisfies never;
  }
}
