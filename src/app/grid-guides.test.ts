import { describe, expect, it } from 'vitest';
import { readGridAxis, stepGridText, type GridTexts } from './grid-guides';

const read = (length: number, texts: Partial<GridTexts>) =>
  readGridAxis(length, { count: '', gap: '', before: '', after: '', ...texts });

describe('readGridAxis', () => {
  it('gives no guides for 0, whatever the margins and the gap', () => {
    expect(read(800, {})).toEqual({ positions: [], problems: {} });
    expect(read(800, { count: '0', gap: '900', before: '900', after: '5' })).toEqual({
      positions: [],
      problems: {},
    });
  });

  it('puts a guide on both sides of each column, shared without a gap', () => {
    expect(read(800, { count: '4' }).positions).toEqual([0, 200, 400, 600, 800]);
    expect(read(800, { count: '1' }).positions).toEqual([0, 800]);
  });

  it('keeps the margins and the gap, per side', () => {
    // 800 - 10 - 30 - 2 × 20 = 720 for 3 columns of 240.
    expect(read(800, { count: '3', gap: '20', before: '10', after: '30' }).positions).toEqual([
      10, 250, 270, 510, 530, 770,
    ]);
    expect(read(800, { count: '2', before: '100' }).positions).toEqual([100, 450, 800]);
    expect(read(800, { count: '2', after: '100' }).positions).toEqual([0, 350, 700]);
  });

  it('shares an uneven room with a difference of 1 px and ends on the margins', () => {
    // 480 - 5 - 6 - 6 × 4 = 445 for 7: 63.57… each.
    const positions = read(480, {
      count: '7',
      gap: '4',
      before: '5',
      after: '6',
    }).positions;
    expect(positions).toEqual([5, 69, 73, 136, 140, 204, 208, 271, 275, 339, 343, 406, 410, 474]);
    const sizes = (positions ?? []).flatMap((at, i, all) =>
      i % 2 === 0 ? [(all[i + 1] ?? NaN) - at] : [],
    );
    expect(sizes).toHaveLength(7);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBe(1);
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBe(445);
    expect(positions?.[0]).toBe(5);
    expect(positions?.at(-1)).toBe(474);
    expect(read(100, { count: '3' }).positions).toEqual([0, 33, 67, 100]);
  });

  it('refuses what leaves less than a pixel to each', () => {
    expect(read(100, { count: '10', gap: '10' }).positions).toHaveLength(20);
    expect(read(100, { count: '10', gap: '11' })).toEqual({
      positions: null,
      problems: { count: 'Does not fit: margins and gaps leave 1 px.' },
    });
    expect(read(100, { count: '1', before: '60', after: '60' })).toEqual({
      positions: null,
      problems: { count: 'Does not fit: margins and gaps leave 0 px.' },
    });
    expect(read(100, { count: '1', before: '50', after: '49' }).positions).toEqual([50, 51]);
  });

  it('refuses more than 100', () => {
    expect(read(800, { count: '100' }).positions).toHaveLength(101);
    expect(read(800, { count: '101' })).toEqual({
      positions: null,
      problems: { count: 'At most 100.' },
    });
  });

  it.each(['-1', '2.5', '2,5', 'two', '1e2'])('refuses “%s” at its own field', (text) => {
    for (const field of ['count', 'gap', 'before', 'after'] as const) {
      expect(read(800, { count: '2', [field]: text })).toEqual({
        positions: null,
        problems: { [field]: 'Type a whole number, 0 or more.' },
      });
    }
  });
});

describe('stepGridText', () => {
  it('steps from a value, by 1 or 10', () => {
    expect(stepGridText('count', '4', 1)).toBe('5');
    expect(stepGridText('gap', ' 12 ', -1)).toBe('11');
    expect(stepGridText('before', '12', 10)).toBe('22');
    expect(stepGridText('after', '12', -10)).toBe('2');
  });

  it('counts an empty field as 0 and does not go below 0', () => {
    expect(stepGridText('gap', '', 1)).toBe('1');
    expect(stepGridText('gap', '', -1)).toBe('0');
    expect(stepGridText('count', '0', -1)).toBe('0');
    expect(stepGridText('before', '3', -10)).toBe('0');
  });

  it('stops columns and rows at the most allowed, but not margins and gaps', () => {
    expect(stepGridText('count', '100', 1)).toBe('100');
    expect(stepGridText('count', '95', 10)).toBe('100');
    expect(stepGridText('count', '500', -1)).toBe('100');
    expect(stepGridText('gap', '100', 1)).toBe('101');
  });

  it.each(['-1', '2.5', 'two'])('leaves “%s” alone', (text) => {
    expect(stepGridText('count', text, 1)).toBeNull();
  });
});
