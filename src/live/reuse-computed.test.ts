import { describe, expect, it } from 'vitest';
import { sameComputed } from './reuse-computed';

describe('sameComputed', () => {
  it('compares text, true/false and numbers by value, 0 equal to -0 and NaN to nothing', () => {
    expect(sameComputed('#FFFF0000', '#FFFF0000')).toBe(true);
    expect(sameComputed('#FFFF0000', '#FFFF0001')).toBe(false);
    expect(sameComputed(true, true)).toBe(true);
    expect(sameComputed(true, 'True')).toBe(false);
    expect(sameComputed(0, -0)).toBe(true);
    expect(sameComputed(1, '1')).toBe(false);
    expect(sameComputed(Number.NaN, Number.NaN)).toBe(false);
  });

  it('compares brushes and other objects by structure', () => {
    const brush = (color: string) => ({ SolidColorBrush: { '@Color': color } });
    expect(sameComputed(brush('#FF123456'), brush('#FF123456'))).toBe(true);
    expect(sameComputed(brush('#FF123456'), brush('#FF654321'))).toBe(false);
    expect(sameComputed({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(sameComputed({ a: 1, b: 2 }, { a: 1 })).toBe(false);
    expect(sameComputed({ a: undefined }, { b: undefined })).toBe(false);
    expect(sameComputed({ a: 1 }, null)).toBe(false);
  });

  it('compares lists entry by entry and never as objects', () => {
    expect(sameComputed([1, { a: 2 }], [1, { a: 2 }])).toBe(true);
    expect(sameComputed([1, 2], [1, 3])).toBe(false);
    expect(sameComputed([1], [1, 2])).toBe(false);
    expect(sameComputed([1], { 0: 1 })).toBe(false);
    expect(sameComputed({ 0: 1 }, [1])).toBe(false);
  });
});
