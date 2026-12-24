// What the gradient settings write, against docs/format/simhub-item-model.md ("GradientItem").
import { describe, expect, it } from 'vitest';
import type { JsonObject } from './dashboard';
import {
  GRADIENT_DIRECTIONS,
  readGradient,
  withDirection,
  withNewStop,
  withoutStop,
  withStop,
} from './gradient';

const XMLNS = 'http://schemas.microsoft.com/winfx/2006/xaml/presentation';
const red = { '@xmlns:a': 'first', '@Color': '#FFFF0000', '@Offset': '0' };
const blue = { '@Color': '#800000FF', '@xmlns:b': 'second', '@Offset': '1' };

/** A brush as SimHub writes it, with keys in an order of its own. */
function brush(stops: unknown = [red, blue], rest: object = {}): JsonObject {
  return JSON.parse(
    JSON.stringify({
      LinearGradientBrush: {
        '@Opacity': '0.5',
        '@StartPoint': '0.5,0',
        '@EndPoint': '0.5,1',
        ...rest,
        '@xmlns': XMLNS,
        'LinearGradientBrush.GradientStops': { '@xmlns:c': 'list', GradientStop: stops },
      },
    }),
  ) as JsonObject;
}

/** As text, so that key order counts. */
const same = (actual: unknown, expected: unknown) => {
  expect(JSON.stringify(actual)).toBe(JSON.stringify(expected));
};

describe('the colour stops', () => {
  it('are read in the order of the file', () => {
    expect(readGradient(brush([blue, red]))).toEqual({
      direction: 'Top to bottom',
      stops: [
        { offset: 1, color: '#800000FF' },
        { offset: 0, color: '#FFFF0000' },
      ],
    });
  });

  it('are moved and recoloured with every other key intact', () => {
    same(
      withStop(brush(), 1, { offset: 0.25 }),
      brush([red, { '@Color': '#800000FF', '@xmlns:b': 'second', '@Offset': '0.25' }]),
    );
    same(
      withStop(brush(), 0, { color: '#FF00FF00' }),
      brush([{ '@xmlns:a': 'first', '@Color': '#FF00FF00', '@Offset': '0' }, blue]),
    );
    const unchanged = brush();
    expect(withStop(unchanged, 1, { offset: 1 })).toBe(unchanged);
  });

  it('are added halfway across the widest gap, in the colour drawn there', () => {
    const three = withNewStop(brush([red, { '@Color': '#FF000000', '@Offset': '0.2' }, blue]));
    same(
      three,
      brush([
        red,
        { '@Color': '#FF000000', '@Offset': '0.2' },
        { '@Color': '#C0000080', '@Offset': '0.6' },
        blue,
      ]),
    );
  });

  it('are removed down to two', () => {
    const green = { '@Color': '#FF00FF00', '@Offset': '0.5' };
    same(withoutStop(brush([red, green, blue]), 1), brush());
    const two = brush();
    expect(withoutStop(two, 0)).toBe(two);
  });

  it('are added to a single one, which SimHub writes without a list', () => {
    same(withNewStop(brush(red)), brush([red, { '@Color': '#FFFF0000', '@Offset': '1' }]));
    expect(readGradient(brush(red))).toMatchObject({ stops: [{ offset: 0 }] });
  });
});

describe('the direction', () => {
  it('writes the two points and keeps the rest', () => {
    for (const { label, start, end } of GRADIENT_DIRECTIONS) {
      const changed = withDirection(brush(), label);
      expect(readGradient(changed)).toMatchObject({ direction: label });
      if (label === 'Top to bottom') continue;
      same(changed, brush([red, blue], { '@StartPoint': start, '@EndPoint': end }));
    }
  });

  it('is recognised wherever a level or upright gradient has its points', () => {
    const level = brush([red, blue], { '@StartPoint': '0,0.5', '@EndPoint': '1,0.5' });
    expect(readGradient(level)).toMatchObject({ direction: 'Left to right' });
    expect(withDirection(level, 'Left to right')).toBe(level);
  });

  it('shows other points as they are', () => {
    const custom = brush([red, blue], { '@StartPoint': '0.1,0', '@EndPoint': '1,0' });
    expect(readGradient(custom)).toMatchObject({ direction: 'Custom: 0.1,0 to 1,0' });
  });

  it('turns absolute points into shares of the box', () => {
    const absolute = brush([red, blue], { '@MappingMode': 'Absolute' });
    expect(withDirection(absolute, 'Left to right')).toMatchObject({
      LinearGradientBrush: { '@MappingMode': 'RelativeToBoundingBox' },
    });
  });
});

describe('a brush the editor cannot draw', () => {
  it.each([
    { SolidColorBrush: { '@Color': '#FFFF0000' } },
    { RadialGradientBrush: {} },
    brush([red, blue], { '@SpreadMethod': 'Repeat' }),
    brush([red, blue], { '@StartPoint': '0.5,1' }),
    brush([red, blue], { '@Unknown': '1' }),
  ])('is not editable', (color) => {
    expect(readGradient(color as JsonObject)).toHaveProperty('problem');
  });
});
