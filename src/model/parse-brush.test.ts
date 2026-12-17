import { describe, expect, it } from 'vitest';
import { serializeDjson } from './export-djson';
import { parseBrush } from './parse-brush';
import { parseDjson } from './parse-djson';

const stops = 'LinearGradientBrush.GradientStops';
const red = { '@Offset': '0', '@Color': '#FFFF0000' };
const green = { '@Offset': '.25', '@Color': '#8000ff00' };
const blue = { '@Offset': '1', '@Color': '#000000FF' };
const linear = (properties: Record<string, unknown>) => ({ LinearGradientBrush: properties });

describe('parseBrush', () => {
  it('sorts stops in a separate drawing view and reads all linear brush attributes', () => {
    const source = linear({
      '@StartPoint': ' 2.5e-1, -2 ',
      '@EndPoint': '12,2',
      '@MappingMode': 'Absolute',
      '@SpreadMethod': 'Pad',
      '@Opacity': '0.65',
      '@xmlns': 'http://schemas.microsoft.com/winfx/2006/xaml/presentation',
      [stops]: { GradientStop: [blue, red, green] },
    });
    expect(parseBrush(source)).toEqual({
      brush: {
        kind: 'LinearGradientBrush',
        startPoint: { x: 0.25, y: -2 },
        endPoint: { x: 12, y: 2 },
        mappingMode: 'Absolute',
        spreadMethod: 'Pad',
        opacity: 0.65,
        stops: [
          { offset: 0, color: { a: 255, r: 255, g: 0, b: 0 } },
          { offset: 0.25, color: { a: 128, r: 0, g: 255, b: 0 } },
          { offset: 1, color: { a: 0, r: 0, g: 0, b: 255 } },
        ],
      },
    });
    expect(source.LinearGradientBrush[stops]).toEqual({ GradientStop: [blue, red, green] });
  });

  it('accepts a single object and supplies WPF defaults for omitted attributes', () => {
    const expected = {
      brush: {
        kind: 'LinearGradientBrush',
        startPoint: { x: 0, y: 0 },
        endPoint: { x: 1, y: 1 },
        mappingMode: 'RelativeToBoundingBox',
        spreadMethod: 'Pad',
        opacity: 1,
        stops: [{ offset: 0.25, color: { a: 128, r: 0, g: 255, b: 0 } }],
      },
    };
    expect(parseBrush(linear({ [stops]: { GradientStop: green } }))).toEqual(expected);
    expect(parseBrush(linear({ [stops]: { GradientStop: [green] } }))).toEqual(expected);
  });

  it.each([undefined, null, '', {}, { GradientStop: [] }])('accepts empty stops: %j', (empty) => {
    expect(parseBrush(linear({ [stops]: empty }))).toMatchObject({ brush: { stops: [] } });
  });

  it.each(['Reflect', 'Repeat', 'Pad'])('preserves explicit %s spread', (spreadMethod) => {
    expect(parseBrush(linear({ '@SpreadMethod': spreadMethod }))).toMatchObject({
      brush: { spreadMethod },
    });
  });

  it('reads an explicit relative mapping and opacity zero', () => {
    expect(
      parseBrush(linear({ '@MappingMode': 'RelativeToBoundingBox', '@Opacity': '0' })),
    ).toMatchObject({ brush: { mappingMode: 'RelativeToBoundingBox', opacity: 0 } });
  });

  it.each([
    ['@StartPoint', '0'],
    ['@StartPoint', '0,0,1'],
    ['@StartPoint', ',0'],
    ['@EndPoint', '1,NaN'],
    ['@EndPoint', '1,Infinity'],
    ['@EndPoint', '1,1e999'],
    ['@EndPoint', null],
    ['@Opacity', '-0.1'],
    ['@Opacity', '1.1'],
    ['@Opacity', ''],
    ['@Opacity', 0.5],
    ['@Opacity', '0.5oops'],
    ['@MappingMode', 'Relative'],
    ['@MappingMode', null],
    ['@SpreadMethod', 'Mirror'],
    ['@SpreadMethod', null],
  ])('reports invalid %s: %j', (key, value) => {
    expect(parseBrush(linear({ [key]: value }))).toHaveProperty(
      'error',
      expect.stringContaining(key),
    );
  });

  it.each([undefined, null, 0, ' ', '0x1', '0.3oops', 'NaN', 'Infinity', '-.01', '1.01'])(
    'reports missing, invalid or unsupported stop offset %j',
    (offset) => {
      expect(
        parseBrush(linear({ [stops]: { GradientStop: { ...red, '@Offset': offset } } })),
      ).toHaveProperty('error', expect.stringContaining('GradientStop 1 @Offset'));
    },
  );

  it.each([undefined, null, 123, '', 'not-a-color', '#GG112233'])(
    'reports invalid stop colour %j',
    (color) => {
      expect(
        parseBrush(linear({ [stops]: { GradientStop: [red, { ...blue, '@Color': color }] } })),
      ).toHaveProperty('error', expect.stringContaining('GradientStop 2 @Color'));
    },
  );

  it.each(['FutureBrush', 'RadialGradientBrush'])('reports unsupported brush type %s', (type) => {
    expect(parseBrush({ [type]: {} })).toEqual({ error: `unsupported brush type ${type}` });
  });

  it('reads a solid brush with alpha and opacity', () => {
    expect(parseBrush({ SolidColorBrush: { '@Color': '#80402010', '@Opacity': '.25' } })).toEqual({
      brush: { kind: 'SolidColorBrush', color: { a: 128, r: 64, g: 32, b: 16 }, opacity: 0.25 },
    });
  });

  it('warns about uninterpreted brush keys without losing them in export', () => {
    const color = linear({
      '@FutureProperty': { nested: [1, 'kept'] },
      [stops]: { GradientStop: red },
    });
    const text = JSON.stringify({
      Screens: [
        {
          Items: [
            {
              $type:
                'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.GradientItem, SimHub.Plugins',
              Color: color,
            },
          ],
        },
      ],
    });
    const result = parseDjson(new TextEncoder().encode(text), 'brush.djson');
    if (!result.ok) throw new Error(result.error.message);
    const item = result.value.Screens?.[0]?.Items?.[0];
    if (item?.kind !== 'GradientItem') throw new Error('Expected GradientItem');
    expect(parseBrush(item.props.Color)).toHaveProperty(
      'error',
      expect.stringContaining('@FutureProperty'),
    );
    expect(serializeDjson(result.value)).toBe(text);
  });
});
