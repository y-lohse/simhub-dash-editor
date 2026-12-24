import { describe, expect, it } from 'vitest';
import type { TextItemProps } from '../model/dashboard';
import { editedText } from './edited-text';

// Every character is 10 wide, and a 10 px font has an ascent of 8 and a descent of 2.
const ctx = {
  font: '',
  measureText: (text: string) => ({
    width: text.length * 10,
    fontBoundingBoxAscent: 8,
    fontBoundingBoxDescent: 2,
  }),
} as unknown as CanvasRenderingContext2D; // Safe: only what is defined above is read.

// Lines 12 high with the baseline 9 down, which is where CSS puts it too: (12 - 10) / 2 + 8.
const fonts = {
  families: new Map([['test', 'Test']]),
  lineMetrics: new Map([['test', { lineSpacing: 1.2, baseline: 0.9 }]]),
};
const box = { left: 100, top: 50, width: 200, height: 100 };
const props: TextItemProps = {
  $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins',
  Font: 'Test',
  FontSize: 10,
  TextPadding: { PaddingLeft: 10, PaddingTop: 5 },
  HorizontalAlignment: 1,
  VerticalAlignment: 1,
};
// Inside the padding: 190 × 95 from (110, 55).

describe('editedText', () => {
  it('puts the field on the block of the lines, wide enough for the caret', () => {
    expect(editedText(ctx, box, props, fonts, 'ab\ncdef')).toMatchObject({
      lineHeight: 12,
      wrap: 'none',
      textAlign: 'left',
      box: { left: 185, top: 90.5, width: 44, height: 24 },
    });
  });

  it('wraps at the width of the padded box, from the left of the block', () => {
    const wrapped = editedText(ctx, box, { ...props, TextWrapping: 2 }, fonts, 'ab\ncdef');

    expect(wrapped.wrap).toBe('anywhere');
    expect(wrapped.box.left).toBe(185);
    expect(wrapped.box.width).toBeCloseTo(190.05);
  });

  it('spaces equal-width characters to put the first and last where they are drawn', () => {
    const equal = { ...props, UseMonospacedText: true, CharWidth: 30 };

    const { letterSpacing, textAlign, box: field } = editedText(ctx, box, equal, fonts, '12');

    // Cells from 175 to 235, so the characters' centres are at 190 and 220.
    expect(letterSpacing).toBe(20);
    expect(textAlign).toBe('center');
    // The field centres a row 60 wide in its width, from 185.
    expect(field.left + (field.width - 60) / 2).toBe(185);
  });
});
