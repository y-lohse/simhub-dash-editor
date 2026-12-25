import { describe, expect, it } from 'vitest';
import type { ColorGradientBindingProps } from '../model/dashboard';
import { scaleColour, scaleStrip, stripPlace } from './colour-scale-strip';

const scale: ColorGradientBindingProps = {
  Mode: 4,
  StartColor: '#000000FF',
  StartColorValue: 0,
  EndColor: '#FF0000FF',
  EndColorValue: 100,
};

describe('the strip of a colour scale', () => {
  it('runs a tenth beyond the values, with the end colours there', () => {
    const strip = scaleStrip(scale);
    expect(strip).toMatchObject({ from: -10, to: 110 });
    expect(strip?.colours[0]).toBe('#000000FF');
    expect(strip?.colours.at(-1)).toBe('#FF0000FF');
    expect(strip?.colours[100]).toBe(scaleColour(scale, -10 + (100.5 / 200) * 120));
  });

  it('keeps the values ascending when the start is above the end', () => {
    const strip = scaleStrip({ ...scale, StartColorValue: 100, EndColorValue: 0 });
    expect(strip?.colours[0]).toBe('#FF0000FF');
    expect(strip?.colours.at(-1)).toBe('#000000FF');
  });

  it('has a width when the values are equal', () => {
    expect(scaleStrip({ ...scale, StartColorValue: 5, EndColorValue: 5 })).toMatchObject({
      from: 4,
      to: 6,
    });
  });

  it('takes the middle into its range only while it is on', () => {
    const middle = { MiddleColor: '#FF00FF00', MiddleColorValue: 500 };
    expect(scaleStrip({ ...scale, ...middle })).toMatchObject({ to: 110 });
    // Outside the end values, the canvas gets no colour either.
    expect(scaleStrip({ ...scale, ...middle, EnableMiddleColor: true })).toBeNull();
  });

  it('is nothing without values', () => {
    expect(scaleStrip({ Mode: 4 })).toBeNull();
  });

  it('places a number along the strip, at an end when beyond it', () => {
    const strip = { from: -10, to: 110, colours: [] };
    expect(stripPlace(strip, 50)).toBe(0.5);
    expect(stripPlace(strip, -40)).toBe(0);
    expect(stripPlace(strip, 400)).toBe(1);
  });
});
