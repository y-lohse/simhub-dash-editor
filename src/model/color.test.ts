import { describe, expect, it } from 'vitest';
import { formatColor, parseColor, parseTypedColor } from './color';

describe('parseColor', () => {
  it('reads the alpha channel first', () => {
    expect(parseColor('#80112233')).toEqual({ a: 0x80, r: 0x11, g: 0x22, b: 0x33 });
  });

  it("reads SimHub's opaque black and transparent white", () => {
    expect(parseColor('#FF000000')).toEqual({ a: 255, r: 0, g: 0, b: 0 });
    expect(parseColor('#00FFFFFF')).toEqual({ a: 0, r: 255, g: 255, b: 255 });
  });

  it('accepts lower-case digits', () => {
    expect(parseColor('#ff4e4e4e')).toEqual({ a: 255, r: 0x4e, g: 0x4e, b: 0x4e });
  });

  it.each(['', '#112233', 'FF000000', '#FF00000', '#FF0000000', '#GG000000', ' #FF000000', 'red'])(
    'rejects %j',
    (text) => {
      expect(parseColor(text)).toBeNull();
    },
  );
});

describe('parseTypedColor', () => {
  const orange = { a: 0xff, r: 0xff, g: 0x88, b: 0 };
  const halfOrange = { a: 0x80, r: 0xff, g: 0x88, b: 0 };

  it.each(['#FF8800', '#ff8800', 'FF8800', 'fF8800', '  #FF8800 '])(
    'reads the six digits of %j as an opaque colour',
    (text) => {
      expect(parseTypedColor(text)).toEqual(orange);
    },
  );

  it.each(['#80FF8800', '#80ff8800', '80FF8800', '80ff8800'])(
    'reads the eight digits of %j with the transparency first',
    (text) => {
      expect(parseTypedColor(text)).toEqual(halfOrange);
    },
  );

  it.each(['', '#', 'FFF', '#FFFF', 'FF880', 'FF88000', 'FF880000F', '##FF8800', 'GG8800', 'red'])(
    'refuses %j',
    (text) => {
      expect(parseTypedColor(text)).toBeNull();
    },
  );
});

describe('formatColor', () => {
  it('writes alpha first, padded and upper case', () => {
    expect(formatColor({ a: 0x0a, r: 0xb0, g: 0x0c, b: 0xde })).toBe('#0AB00CDE');
  });

  it('round-trips a parsed colour', () => {
    const parsed = parseColor('#2c121212');
    expect(parsed).not.toBeNull();
    if (parsed) expect(formatColor(parsed)).toBe('#2C121212');
  });

  it.each([256, -1, 1.5, Number.NaN])('throws for channel value %s', (value) => {
    expect(() => formatColor({ a: 255, r: value, g: 0, b: 0 })).toThrow(RangeError);
  });
});
