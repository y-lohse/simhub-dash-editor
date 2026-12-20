import { describe, expect, it } from 'vitest';
import { readColorText } from './color-text';

describe('readColorText', () => {
  it.each([
    ['#aB3', 255, 170, 187, 51],
    ['#4aB3', 68, 170, 187, 51],
    ['#a0Bc3D', 255, 160, 188, 61],
    ['\t#4Ea0Bc3D\n', 78, 160, 188, 61],
    ['red', 255, 255, 0, 0],
    ['\u0085 DeepSkyBlue\u00A0', 255, 0, 191, 255],
    ['tRaNsPaReNt', 0, 255, 255, 255],
    ['LightGoldenrodYellow', 255, 250, 250, 210],
    ['Gray', 255, 128, 128, 128],
    ['sc#1, 0.5, 0', 255, 255, 188, 0],
    ['  sc# .5\t.25 , 3e-3 +7.5e-1  ', 128, 137, 10, 225],
    ['sc#1.2, -0.5, .004, 2', 255, 0, 13, 255],
    ['sc#-0.4, NaN, -Infinity, Infinity', 0, 0, 0, 255],
  ])('reads %j as ARGB', (text, a, r, g, b) => {
    expect(readColorText(text)).toEqual({ a, r, g, b });
  });

  it.each([
    '',
    '   ',
    '#12',
    '#12345',
    '#1234567',
    '#123456789',
    '#abcdex',
    '#aa bb cc',
    'aa0000',
    'Deep Sky Blue',
    'grey',
    'rebeccapurple',
    'constructor',
    '\uFEFFRed',
    'rgb(255,0,0)',
    'SC#1,0,0',
    'sc#1,0',
    'sc#1,0,0,1,1',
    'sc#1,,0,0',
    'sc#1,0,0,',
    'sc#,1,0,0',
    'sc#1;0;0',
    'sc#0x1,0,0',
    'sc#1e50,0,0',
    'ContextColor file:///profile.icc 1,1,0,0',
  ])('rejects %j', (text) => {
    expect(readColorText(text)).toBeNull();
  });
});
