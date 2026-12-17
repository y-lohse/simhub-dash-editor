// Imitates SimHub's WPF TextBlock: docs/format/simhub-item-model.md ("TextItem layout").
import type { Box } from './geometry';

/** `HorizontalAlignment`/`VerticalAlignment`: 0 left or top, 1 centre, 2 right or bottom. */
export type Alignment = 0 | 1 | 2;

/** WPF's `TextWrapping`: 0 `WrapWithOverflow`, 1 `NoWrap`, 2 `Wrap`. */
export type TextWrapping = 0 | 1 | 2;

export interface TextLayoutInput {
  text: string;
  /** The item's box minus its `TextPadding`. */
  area: Box;
  horizontal: Alignment;
  vertical: Alignment;
  wrapping: TextWrapping;
  /** Height of one line. */
  lineSpacing: number;
  /** From the top of a line to its baseline. */
  baseline: number;
  /** Advance width of a run of text in the item's font. */
  measure: (text: string) => number;
}

export interface LaidOutLine {
  text: string;
  /** Left end of the line's baseline. */
  x: number;
  y: number;
}

export interface TextLayout {
  lines: LaidOutLine[];
  /** The lines' block is wider or taller than the area, so WPF clips it to the area. */
  overflows: boolean;
}

interface MonospacedTextLayoutInput extends Omit<TextLayoutInput, 'wrapping'> {
  charWidth: number;
  specialCharsWidth: number;
  specialChars: string;
}

const LINE_BREAK = /\r\n|[\r\n\u2028\u2029]/;

export function layoutText(input: TextLayoutInput): TextLayout {
  const { area, measure } = input;
  const width = Math.max(0, area.width);
  const height = Math.max(0, area.height);
  const lines = input.text
    .split(LINE_BREAK)
    .flatMap((paragraph) =>
      input.wrapping === 1 ? [paragraph] : wrapParagraph(paragraph, width, input.wrapping, measure),
    );
  const blockWidth = Math.max(...lines.map((line) => measure(line.trimEnd())));
  const blockHeight = lines.length * input.lineSpacing;
  const left = area.left + alignmentOffset(width, blockWidth, input.horizontal);
  const top = area.top + alignmentOffset(height, blockHeight, input.vertical);
  return {
    lines: lines.map((text, index) => ({
      text,
      x: left,
      y: top + index * input.lineSpacing + input.baseline,
    })),
    overflows: blockWidth > width || blockHeight > height,
  };
}

export function layoutMonospacedText(input: MonospacedTextLayoutInput): {
  glyphs: LaidOutLine[];
  overflows: boolean;
} {
  const { text, area, horizontal, vertical, lineSpacing, baseline, measure } = input;
  if (text === '') return { glyphs: [], overflows: false };

  const width = Math.max(0, area.width);
  const height = Math.max(0, area.height);
  const rows = text.split(LINE_BREAK);
  const blockHeight = rows.length * lineSpacing;
  const top = area.top + alignmentOffset(height, blockHeight, vertical);
  const specialChars = new Set(input.specialChars);
  let overflows = blockHeight > height;

  const glyphs = rows.flatMap((row, index) => {
    let rowWidth = 0;
    const cells = Array.from(row, (char) => {
      const cellWidth =
        char !== ' ' && specialChars.has(char) ? input.specialCharsWidth : input.charWidth;
      const center = rowWidth + cellWidth / 2;
      rowWidth += cellWidth;
      return { char, center };
    });
    if (rowWidth > width) overflows = true;
    const left = area.left + alignmentOffset(width, rowWidth, horizontal);
    const y = top + index * lineSpacing + baseline;
    return cells.map(({ char, center }) => ({
      text: char,
      x: left + center - measure(char) / 2,
      y,
    }));
  });
  return { glyphs, overflows };
}

function alignmentOffset(available: number, size: number, alignment: Alignment): number {
  return ((available - size) * alignment) / 2;
}

/** Fills each line greedily; trailing spaces never push a word to the next line. */
function wrapParagraph(
  paragraph: string,
  width: number,
  wrapping: 0 | 2,
  measure: (text: string) => number,
): string[] {
  const words = paragraph.match(/\s*\S+\s*/g);
  if (words === null) return [paragraph];
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line + word;
    if (line === '' || measure(candidate.trimEnd()) <= width) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
    if (wrapping === 2) {
      while (Array.from(line.trimEnd()).length > 1 && measure(line.trimEnd()) > width) {
        const head = fittingPrefix(line, width, measure);
        lines.push(head);
        line = line.slice(head.length);
      }
    }
  }
  lines.push(line);
  return lines;
}

/** The longest prefix that fits, at least one character. */
function fittingPrefix(text: string, width: number, measure: (text: string) => number): string {
  const chars = Array.from(text);
  let end = 1;
  while (
    end < chars.length &&
    measure(
      chars
        .slice(0, end + 1)
        .join('')
        .trimEnd(),
    ) <= width
  )
    end++;
  return chars.slice(0, end).join('');
}
