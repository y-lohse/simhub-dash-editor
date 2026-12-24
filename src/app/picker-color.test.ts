import { describe, expect, it } from 'vitest';
import { fromPickerColor, pickerColor } from './picker-color';

describe('the picker colour', () => {
  it('moves transparency from the front to the back, and back again', () => {
    expect(pickerColor('#80112233')).toBe('#11223380');
    expect(fromPickerColor('#11223380')).toBe('#80112233');
    expect(pickerColor('#00FFAA01')).toBe('#ffaa0100');
    expect(fromPickerColor('#ffaa0100')).toBe('#00FFAA01');
  });

  it('is transparent for a colour that cannot be read', () => {
    expect(pickerColor('')).toBe('#ffffff00');
    expect(pickerColor('Red')).toBe('#ffffff00');
  });

  it('refuses anything but #RRGGBBAA', () => {
    expect(fromPickerColor('#112233')).toBeUndefined();
    expect(fromPickerColor('rgba(1, 2, 3, 0.5)')).toBeUndefined();
  });
});
