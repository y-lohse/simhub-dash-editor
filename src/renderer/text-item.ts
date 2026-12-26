import type { TextItemProps } from '../model/dashboard';
import { effective, PADDING_STYLE_DEFAULTS, TEXT_ITEM_DEFAULTS } from '../model/defaults';
import { cssColor } from './css-color';
import type { LoadedFonts } from './font-faces';
import { cssFont, resolveFont } from './font-resolution';
import type { Box } from './geometry';
import type { RenderContext } from './render-context';
import type { ScreenAssets, ScreenContext } from './render-screen';
import { layoutMonospacedText, layoutText, type Alignment, type TextWrapping } from './text-layout';
import { drawShadow, textShadow } from './text-shadow';

/** What text drawing needs from the dashboard's loaded fonts. */
export type TextFonts = Pick<LoadedFonts, 'families' | 'simhubNames' | 'lineMetrics'>;

/**
 * Draws a TextItem's text inside `box`, with SimHub's alignment, padding and wrapping. Font
 * problems are not reported here: `fontWarnings` reports them once per dashboard file.
 */
export function drawText<Bitmap>(
  ctx: ScreenContext<Bitmap>,
  box: Box,
  props: TextItemProps,
  { fonts, createSurface }: Pick<ScreenAssets<Bitmap>, 'fonts' | 'createSurface'>,
  label: string,
  warnings: string[],
): void {
  const size = effective(props, TEXT_ITEM_DEFAULTS, 'FontSize');
  if (!(size > 0)) {
    warnings.push(
      `${label} has FontSize ${String(size)}, which is not positive; no text is drawn.`,
    );
    return;
  }
  const colorText = effective(props, TEXT_ITEM_DEFAULTS, 'TextColor');
  const color = cssColor(colorText);
  if (color === null) {
    warnings.push(`${label} has an invalid TextColor "${colorText}"; no text is drawn.`);
    return;
  }

  const { font, lineSpacing, baseline } = setFont(ctx, props, fonts, size);
  const area = paddedArea(box, props);
  const input = {
    text: effective(props, TEXT_ITEM_DEFAULTS, 'Text'),
    area,
    horizontal: alignment(props, 'HorizontalAlignment', label, warnings),
    vertical: alignment(props, 'VerticalAlignment', label, warnings),
    lineSpacing,
    baseline,
    measure: (text: string) => ctx.measureText(text).width,
  };
  const wrap = wrapping(props, label, warnings);
  if (props.UseMonospacedText === true && wrap !== 1) {
    warnings.push(`${label} uses TextWrapping with UseMonospacedText; drawn without wrapping.`);
  }
  const layout =
    props.UseMonospacedText === true
      ? layoutMonospacedText({
          ...input,
          charWidth: cellWidth(props, 'CharWidth', label, warnings),
          specialCharsWidth: cellWidth(props, 'SpecialCharsWidth', label, warnings),
          specialChars: effective(props, TEXT_ITEM_DEFAULTS, 'SpecialChars'),
        })
      : layoutText({ ...input, wrapping: wrap });

  ctx.save();
  if (layout.overflows) {
    ctx.beginPath();
    ctx.rect(area.left, area.top, Math.max(0, area.width), Math.max(0, area.height));
    ctx.clip();
  }
  const paint = (target: RenderContext) => {
    target.font = font;
    target.fillStyle = color;
    target.textAlign = 'left';
    target.textBaseline = 'alphabetic';
    for (const run of 'glyphs' in layout ? layout.glyphs : layout.lines) {
      target.fillText(run.text, run.x, run.y);
    }
  };
  const shadow = textShadow(props, label, warnings);
  if (shadow !== null) drawShadow(ctx, box, shadow, createSurface, paint);
  paint(ctx);
  ctx.restore();
}

/** What measuring text needs of a canvas context. */
export interface TextMeasure {
  font: string;
  measureText: (
    text: string,
  ) => Pick<TextMetrics, 'width' | 'fontBoundingBoxAscent' | 'fontBoundingBoxDescent'>;
}

/** Sets the context's font to the item's, and says how high its lines are. */
export function setFont(
  ctx: TextMeasure,
  props: TextItemProps,
  fonts: TextFonts,
  size: number,
): { font: string; lineSpacing: number; baseline: number } {
  const font = cssFont(resolveFont(props, fonts).font, size);
  ctx.font = font;
  const metrics = fonts.lineMetrics.get(props.Font?.toLowerCase() ?? '');
  if (metrics !== undefined) {
    return { font, lineSpacing: metrics.lineSpacing * size, baseline: metrics.baseline * size };
  }
  // The browser's fallback font: its own ascent and descent, as no tables are at hand.
  const measured = ctx.measureText('');
  return {
    font,
    lineSpacing: measured.fontBoundingBoxAscent + measured.fontBoundingBoxDescent,
    baseline: measured.fontBoundingBoxAscent,
  };
}

export function cellWidth(
  props: TextItemProps,
  key: 'CharWidth' | 'SpecialCharsWidth',
  label: string,
  warnings: string[],
): number {
  const width = effective(props, TEXT_ITEM_DEFAULTS, key);
  if (Number.isFinite(width) && width >= 0) return width;
  const fallback = TEXT_ITEM_DEFAULTS[key];
  warnings.push(`${label} has invalid ${key} ${String(width)}; drawn with ${String(fallback)}.`);
  return fallback;
}

export function paddedArea(box: Box, props: TextItemProps): Box {
  const padding = props.TextPadding ?? {};
  const side = (key: keyof typeof PADDING_STYLE_DEFAULTS) =>
    Math.max(0, effective(padding, PADDING_STYLE_DEFAULTS, key));
  const left = side('PaddingLeft');
  const top = side('PaddingTop');
  return {
    left: box.left + left,
    top: box.top + top,
    width: box.width - left - side('PaddingRight'),
    height: box.height - top - side('PaddingBottom'),
  };
}

export function alignment(
  props: TextItemProps,
  key: 'HorizontalAlignment' | 'VerticalAlignment',
  label: string,
  warnings: string[],
): Alignment {
  const value = effective(props, TEXT_ITEM_DEFAULTS, key);
  if (value === 0 || value === 1 || value === 2) return value;
  warnings.push(`${label} has ${key} ${String(value)}, which is not 0, 1 or 2; drawn as 0.`);
  return 0;
}

export function wrapping(props: TextItemProps, label: string, warnings: string[]): TextWrapping {
  const value = effective(props, TEXT_ITEM_DEFAULTS, 'TextWrapping');
  if (value === 0 || value === 1 || value === 2) return value;
  warnings.push(
    `${label} has TextWrapping ${String(value)}, which is not a WPF TextWrapping; drawn without wrapping.`,
  );
  return 1;
}
