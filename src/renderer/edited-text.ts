// Where a field must be for its text to lie where `drawText` draws it.
import type { TextItemProps } from '../model/dashboard';
import { effective, TEXT_ITEM_DEFAULTS } from '../model/defaults';
import { cssColor } from './css-color';
import type { Box } from './geometry';
import type { RenderContext } from './render-context';
import { alignment, cellWidth, paddedArea, setFont, wrapping, type TextFonts } from './text-item';
import { layoutMonospacedText, layoutText } from './text-layout';

/** Room for the caret after the longest line. */
const CARET = 4;

/** A field of several lines, without padding or border, in the coordinates of the item's box. */
export interface EditedText {
  /** A CSS `font`. */
  font: string;
  color: string;
  lineHeight: number;
  letterSpacing: number;
  textAlign: 'left' | 'center' | 'right';
  /** `words` breaks between words only, `anywhere` also inside one that does not fit. */
  wrap: 'none' | 'words' | 'anywhere';
  box: Box;
}

/** The field for `text`, as typed, of a TextItem drawn inside `box`. */
export function editedText(
  ctx: Pick<RenderContext, 'font' | 'measureText'>,
  box: Box,
  props: TextItemProps,
  fonts: TextFonts,
  text: string,
): EditedText {
  // What `drawText` draws nothing with still has to be typed in.
  const written = effective(props, TEXT_ITEM_DEFAULTS, 'FontSize');
  const size = written > 0 ? written : TEXT_ITEM_DEFAULTS.FontSize;
  const color =
    cssColor(effective(props, TEXT_ITEM_DEFAULTS, 'TextColor')) ??
    cssColor(TEXT_ITEM_DEFAULTS.TextColor) ??
    'white';
  const { font, lineSpacing, baseline } = setFont(ctx, props, fonts, size);
  const measured = ctx.measureText('');
  const ascent = measured.fontBoundingBoxAscent;
  // CSS centres a font's ascent and descent in the line height.
  const fieldBaseline = (lineSpacing - ascent - measured.fontBoundingBoxDescent) / 2 + ascent;
  const measure = (run: string) => ctx.measureText(run).width;

  const area = paddedArea(box, props);
  const areaWidth = Math.max(0, area.width);
  const areaHeight = Math.max(0, area.height);
  const horizontal = alignment(props, 'HorizontalAlignment', '', []);
  const vertical = alignment(props, 'VerticalAlignment', '', []);
  const monospaced = props.UseMonospacedText === true;
  const wrapped = monospaced ? 1 : wrapping(props, '', []);
  const { lines } = layoutText({
    text,
    area,
    horizontal,
    vertical,
    wrapping: wrapped,
    lineSpacing,
    baseline,
    measure,
  });
  const top = area.top + ((areaHeight - lines.length * lineSpacing) * vertical) / 2;
  const common = {
    font,
    color,
    lineHeight: lineSpacing,
    letterSpacing: 0,
    textAlign: 'left' as const,
  };
  const place = (left: number, width: number) => ({
    left,
    top: top + baseline - fieldBaseline,
    width,
    height: lines.length * lineSpacing,
  });

  if (monospaced) {
    const { glyphs } = layoutMonospacedText({
      text,
      area,
      horizontal,
      vertical,
      lineSpacing,
      baseline,
      measure,
      charWidth: cellWidth(props, 'CharWidth', '', []),
      specialCharsWidth: cellWidth(props, 'SpecialCharsWidth', '', []),
      specialChars: effective(props, TEXT_ITEM_DEFAULTS, 'SpecialChars'),
    });
    // A field cannot give each character a cell of its own. One spacing for all of them puts the
    // first and last characters of the longest row where they are drawn.
    const rows = [...new Set(glyphs.map(({ y }) => y))].map((y) => glyphs.filter((g) => g.y === y));
    const longest = rows.reduce((a, b) => (b.length > a.length ? b : a), []);
    const [first] = longest;
    const last = longest.at(-1);
    const advances = longest.map((glyph) => measure(glyph.text));
    const natural = advances.reduce((sum, advance) => sum + advance, 0);
    let letterSpacing = 0;
    if (first !== undefined && last !== undefined) {
      const ends = measure(first.text) + measure(last.text);
      letterSpacing =
        longest.length === 1
          ? cellWidth(props, 'CharWidth', '', []) - natural
          : (last.x +
              measure(last.text) / 2 -
              first.x -
              measure(first.text) / 2 -
              natural +
              ends / 2) /
            (longest.length - 1);
    }
    const rowWidth = natural + longest.length * letterSpacing;
    const width = Math.max(areaWidth, rowWidth) + CARET;
    const start = first?.x ?? area.left + (areaWidth * horizontal) / 2;
    return {
      ...common,
      letterSpacing,
      textAlign: (['left', 'center', 'right'] as const)[horizontal],
      wrap: 'none',
      box: place(start - ((width - rowWidth) * horizontal) / 2, width),
    };
  }
  const left = lines[0]?.x ?? area.left;
  const longest = Math.max(...lines.map((line) => measure(line.text.trimEnd())));
  if (wrapped === 1) {
    const full = Math.max(...lines.map((line) => measure(line.text)));
    return { ...common, wrap: 'none', box: place(left, full + CARET) };
  }
  return {
    ...common,
    wrap: wrapped === 2 ? 'anywhere' : 'words',
    // The browser's layout rounds widths, which must not move a word that just fits.
    box: place(left, Math.max(areaWidth, longest) + 0.05),
  };
}
