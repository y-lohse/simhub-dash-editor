import { describe, expect, it } from 'vitest';
import { applyChanges, normaliseLineBreaks } from './line-breaks';

const windows = "if(\r\n\t[Flag_Yellow],\r\n\t'a',\r\n\t'b'\r\n)\r\n";

/** The offset of `text` in the normalised form of `original`. */
const at = (original: string, text: string) => normaliseLineBreaks(original).indexOf(text);

describe('applyChanges', () => {
  it('changes nothing without changes', () => {
    expect(applyChanges(windows, [])).toBe(windows);
  });

  it('changes one character and nothing else', () => {
    const from = at(windows, "b'");
    expect(applyChanges(windows, [{ from, to: from + 1, insert: 'c' }])).toBe(
      windows.replace("'b'", "'c'"),
    );
  });

  it('writes a new line break like the others', () => {
    const from = at(windows, ',');
    expect(applyChanges(windows, [{ from, to: from, insert: '\n' }])).toBe(
      windows.replace(',', '\r\n,'),
    );
    expect(applyChanges('a', [{ from: 1, to: 1, insert: '\nb' }])).toBe('a\nb');
  });

  it('removes a whole line break at once', () => {
    expect(applyChanges('a\r\nb\r\nc', [{ from: 1, to: 2, insert: '' }])).toBe('ab\r\nc');
  });

  it('keeps the breaks of a text that mixes them, around several changes', () => {
    expect(
      applyChanges('a\nb\r\nc\rd', [
        { from: 0, to: 1, insert: 'A' },
        { from: 4, to: 5, insert: 'C' },
        { from: 6, to: 7, insert: 'D' },
      ]),
    ).toBe('A\nb\r\nC\rD');
  });
});
