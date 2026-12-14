import { expect, it } from 'vitest';
import { cssColor } from './css-color';

it('reads #AARRGGBB with the alpha first', () => {
  expect(cssColor('#80FF0000')).toBe(`rgba(255, 0, 0, ${String(128 / 255)})`);
  expect(cssColor('#FF1D1D1D')).toBe('rgba(29, 29, 29, 1)');
  expect(cssColor('#00FFFFFF')).toBe('rgba(255, 255, 255, 0)');
});

it('is null for anything else', () => {
  expect(cssColor('#FF0000')).toBeNull();
  expect(cssColor('red')).toBeNull();
});
