import { describe, expect, it } from 'vitest';
import { TEXT_ITEM_DEFAULTS } from '../model/defaults';
import { layoutMonospacedText, layoutText, type TextLayoutInput } from './text-layout';

// Every character is 10 px wide, so widths can be worked out by hand.
const measure = (text: string) => Array.from(text).length * 10;

function layout(input: Partial<TextLayoutInput>) {
  return layoutText({
    text: 'abcd',
    area: { left: 10, top: 20, width: 100, height: 50 },
    horizontal: 0,
    vertical: 0,
    wrapping: 1,
    lineSpacing: 12,
    baseline: 9,
    measure,
    ...input,
  });
}

const texts = (input: Partial<TextLayoutInput>) => layout(input).lines.map((line) => line.text);

describe('layoutText alignment', () => {
  // "abcd" is 40 × 12 in a 100 × 50 area at (10, 20).
  it.each([
    [0, 10],
    [1, 10 + 30],
    [2, 10 + 60],
  ] as const)('places the line for HorizontalAlignment %i at x %i', (horizontal, x) => {
    expect(layout({ horizontal }).lines).toEqual([{ text: 'abcd', x, y: 20 + 9 }]);
  });

  it.each([
    [0, 20 + 9],
    [1, 20 + 19 + 9],
    [2, 20 + 38 + 9],
  ] as const)(
    'places the line box, not the ink, for VerticalAlignment %i: baseline at y %i',
    (vertical, y) => {
      expect(layout({ vertical }).lines).toEqual([{ text: 'abcd', x: 10, y }]);
    },
  );

  it('aligns several lines as one block, left-aligned with each other', () => {
    // Block 60 × 24: x = 10 + (100 − 60) / 2, top = 20 + (50 − 24) / 2.
    expect(layout({ text: 'ab\r\nabcdef', horizontal: 1, vertical: 1 }).lines).toEqual([
      { text: 'ab', x: 30, y: 33 + 9 },
      { text: 'abcdef', x: 30, y: 33 + 12 + 9 },
    ]);
  });

  it('ignores trailing spaces when aligning', () => {
    expect(layout({ text: 'abcd   ', horizontal: 2 }).lines[0]?.x).toBe(10 + 60);
  });

  it('centres a block larger than the area on both sides', () => {
    // 120 × 12 text in a 100 × 10 area.
    const result = layout({
      text: 'abcdefghijkl',
      area: { left: 10, top: 20, width: 100, height: 10 },
      horizontal: 1,
      vertical: 1,
    });
    expect(result.lines).toEqual([{ text: 'abcdefghijkl', x: 10 - 10, y: 20 - 1 + 9 }]);
    expect(result.overflows).toBe(true);
  });

  it('keeps a right- or bottom-aligned overflowing block against that edge', () => {
    const result = layout({
      text: 'abcdefghijkl',
      area: { left: 10, top: 20, width: 100, height: 10 },
      horizontal: 2,
      vertical: 2,
    });
    expect(result.lines).toEqual([{ text: 'abcdefghijkl', x: 10 - 20, y: 20 - 2 + 9 }]);
  });

  it('treats an area narrower or shorter than nothing as empty', () => {
    const result = layout({ area: { left: 10, top: 20, width: -30, height: -5 }, horizontal: 1 });
    expect(result.lines).toEqual([{ text: 'abcd', x: 10 - 20, y: 20 + 9 }]);
    expect(result.overflows).toBe(true);
    // Centred in a height of 0, not −5: the 12 px line box starts 6 px above the area.
    const centred = layout({ area: { left: 10, top: 20, width: 100, height: -5 }, vertical: 1 });
    expect(centred.lines).toEqual([{ text: 'abcd', x: 10, y: 20 - 6 + 9 }]);
    const bottom = layout({ area: { left: 10, top: 20, width: 100, height: -5 }, vertical: 2 });
    expect(bottom.lines).toEqual([{ text: 'abcd', x: 10, y: 20 - 12 + 9 }]);
  });

  it('reports whether the block fits the area', () => {
    expect(layout({ text: 'abcdefghij' }).overflows).toBe(false);
    expect(layout({ text: 'abcdefghijk' }).overflows).toBe(true);
    expect(layout({ text: 'a\r\nb\r\nc\r\nd' }).overflows).toBe(false);
    expect(layout({ text: 'a\r\nb\r\nc\r\nd\r\ne' }).overflows).toBe(true);
  });
});

describe('layoutText line breaks and wrapping', () => {
  it('starts a new line at \\r\\n, \\n and \\r', () => {
    expect(texts({ text: 'a\r\nb\nc\rd' })).toEqual(['a', 'b', 'c', 'd']);
    expect(layout({ text: 'a\r\nb\nc' }).lines.map((line) => line.y)).toEqual([29, 41, 53]);
  });

  it('keeps empty lines', () => {
    expect(texts({ text: 'a\r\n\r\nb' })).toEqual(['a', '', 'b']);
  });

  it('does not wrap with NoWrap (1)', () => {
    expect(texts({ text: 'The quick brown fox jumps' })).toEqual(['The quick brown fox jumps']);
  });

  it('wraps after spaces with Wrap (2), filling each line', () => {
    // "The quick" is 90 wide; "The quick brown" 150.
    expect(texts({ text: 'The quick brown fox jumps over', wrapping: 2 })).toEqual([
      'The quick ',
      'brown fox ',
      'jumps over',
    ]);
  });

  it('lets trailing spaces hang instead of pushing a word to the next line', () => {
    expect(texts({ text: 'abcd efghi   jk', wrapping: 2 })).toEqual(['abcd efghi   ', 'jk']);
  });

  it('keeps the leading spaces of a wrapped paragraph', () => {
    expect(texts({ text: '  ab cd', wrapping: 2 })).toEqual(['  ab cd']);
    expect(texts({ text: '  abcd efgh', wrapping: 2, area: area(70) })).toEqual([
      '  abcd ',
      'efgh',
    ]);
  });

  it('wraps each paragraph separately', () => {
    expect(texts({ text: 'abcd efgh ijkl\r\nmn', wrapping: 2 })).toEqual([
      'abcd efgh ',
      'ijkl',
      'mn',
    ]);
  });

  it('breaks a word wider than the line between characters with Wrap (2)', () => {
    expect(texts({ text: 'ab cdefghijklmnop', wrapping: 2, area: area(50) })).toEqual([
      'ab ',
      'cdefg',
      'hijkl',
      'mnop',
    ]);
  });

  it('lets a word wider than the line overflow with WrapWithOverflow (0)', () => {
    const result = layout({ text: 'ab cdefghijklmnop qr', wrapping: 0, area: area(50) });
    expect(result.lines.map((line) => line.text)).toEqual(['ab ', 'cdefghijklmnop ', 'qr']);
    expect(result.overflows).toBe(true);
  });

  it('puts at least one character on each line', () => {
    expect(texts({ text: 'abc', wrapping: 2, area: area(5) })).toEqual(['a', 'b', 'c']);
  });

  it('keeps every wrapped line, even those below the area', () => {
    const result = layout({
      text: 'abcd efgh ijkl',
      wrapping: 2,
      area: { left: 0, top: 0, width: 50, height: 30 },
    });
    expect(result.lines.map((line) => [line.text, line.y])).toEqual([
      ['abcd ', 9],
      ['efgh ', 21],
      ['ijkl', 33],
    ]);
    expect(result.overflows).toBe(true);
  });
});

function layoutCells(input: Partial<Parameters<typeof layoutMonospacedText>[0]>) {
  return layoutMonospacedText({
    text: 'A.',
    area: { left: 10, top: 20, width: 100, height: 50 },
    horizontal: 0,
    vertical: 0,
    lineSpacing: 12,
    baseline: 9,
    measure,
    charWidth: 30,
    specialCharsWidth: 12,
    specialChars: TEXT_ITEM_DEFAULTS.SpecialChars,
    ...input,
  });
}

describe('layoutMonospacedText', () => {
  const positions = (result: ReturnType<typeof layoutCells>) =>
    result.glyphs.map(({ text, x }) => [text, x]);

  it('uses the default punctuation set and counts a space as a full cell', () => {
    const result = layoutCells({
      text: 'A. ,:;B',
      area: { left: 10, top: 20, width: 240, height: 50 },
      charWidth: TEXT_ITEM_DEFAULTS.CharWidth,
      specialCharsWidth: TEXT_ITEM_DEFAULTS.SpecialCharsWidth,
    });
    expect(positions(result)).toEqual([
      ['A', 25],
      ['.', 55],
      [' ', 85],
      [',', 115],
      [':', 135],
      [';', 155],
      ['B', 185],
    ]);
    expect(result.overflows).toBe(false);
  });

  it('replaces the default set with the explicit set, including an empty one', () => {
    expect(positions(layoutCells({ text: '.: ', specialChars: '. ' }))).toEqual([
      ['.', 11],
      [':', 32],
      [' ', 62],
    ]);
    expect(positions(layoutCells({ text: '.:', specialChars: '' }))).toEqual([
      ['.', 20],
      [':', 50],
    ]);
  });

  it.each([
    [0, 20, 41],
    [1, 49, 70],
    [2, 78, 99],
  ] as const)('aligns the 42 px row within the padded area for H %i', (horizontal, a, dot) => {
    expect(layoutCells({ horizontal }).glyphs).toEqual([
      { text: 'A', x: a, y: 29 },
      { text: '.', x: dot, y: 29 },
    ]);
  });

  it('keeps glyphs full size when their advances exceed the cell width', () => {
    const result = layoutCells({ text: 'WW', charWidth: 4 });
    expect(positions(result)).toEqual([
      ['W', 7],
      ['W', 11],
    ]);
    expect(result.overflows).toBe(false);
  });

  it('returns no glyphs for empty text', () => {
    expect(layoutCells({ text: '', area: area(0) })).toEqual({ glyphs: [], overflows: false });
  });

  it('counts an emoji as a single character and counts a trailing space for alignment', () => {
    expect(positions(layoutCells({ text: '😀A ', horizontal: 2 }))).toEqual([
      ['😀', 30],
      ['A', 60],
      [' ', 90],
    ]);
  });

  it('aligns each explicit row and keeps blank rows in the vertical block', () => {
    expect(layoutCells({ text: 'A\r\n\r\nB.', horizontal: 2, vertical: 2 }).glyphs).toEqual([
      { text: 'A', x: 90, y: 43 },
      { text: 'B', x: 78, y: 67 },
      { text: '.', x: 99, y: 67 },
    ]);
  });

  it('reports cell row and line box overflow', () => {
    expect(layoutCells({ area: area(42) }).overflows).toBe(false);
    expect(layoutCells({ area: area(41) }).overflows).toBe(true);
    expect(layoutCells({ area: { ...area(42), height: 11 } }).overflows).toBe(true);
  });
});

function area(width: number) {
  return { left: 0, top: 0, width, height: 100 };
}
