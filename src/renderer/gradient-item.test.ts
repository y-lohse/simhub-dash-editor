import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import type { GradientItemProps } from '../model/dashboard';
import { renderScreen } from './render-screen';
import { NO_WIDGETS } from './test-fixtures/no-widgets';

const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const BLUE = [0, 0, 255, 255];
const BLACK = [0, 0, 0, 255];
const stops = 'LinearGradientBrush.GradientStops';
const greenStop = { '@Offset': '0.25', '@Color': '#FF00FF00' };
const colors = {
  GradientStop: [
    { '@Offset': '1', '@Color': '#FF0000FF' },
    { '@Offset': '0', '@Color': '#FFFF0000' },
    greenStop,
  ],
};

function render(Color: GradientItemProps['Color'], props: Partial<GradientItemProps> = {}) {
  const ctx = createCanvas(240, 150).getContext('2d');
  const { warnings } = renderScreen(
    ctx,
    { width: 240, height: 150 },
    { BackgroundColor: '#FF000000' },
    {
      BackgroundColor: '#FF000000',
      Items: [
        {
          kind: 'GradientItem',
          props: {
            $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.GradientItem, SimHub.Plugins',
            Name: 'test brush',
            Visible: true,
            Left: 10,
            Top: 20,
            Width: 200,
            Height: 100,
            Color,
            ...props,
          },
        },
      ],
    },
    {
      fonts: { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() },
      images: new Map(),
      ...NO_WIDGETS,
    },
  );
  return { warnings, pixel: (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data] };
}

function near(pixel: number[], expected: number[], tolerance = 2) {
  expect(pixel).toHaveLength(expected.length);
  expected.forEach((value, index) => {
    expect(Math.abs((pixel[index] ?? NaN) - value)).toBeLessThanOrEqual(tolerance);
  });
}

describe('GradientItem', () => {
  it('pads both ends and puts the unsorted middle stop a quarter of the way along the brush', () => {
    const { pixel, warnings } = render({
      LinearGradientBrush: {
        '@StartPoint': '.2025,0',
        '@EndPoint': '.8025,0',
        [stops]: colors,
      },
    });
    expect(warnings).toEqual([]);
    expect(pixel(20, 70)).toEqual(RED);
    expect(pixel(80, 70)).toEqual(GREEN);
    expect(pixel(200, 70)).toEqual(BLUE);
    expect(pixel(9, 70)).toEqual(BLACK);
  });

  it('uses the height for vertical gradients, independently of x', () => {
    const { pixel } = render({
      LinearGradientBrush: {
        '@StartPoint': '0,.205',
        '@EndPoint': '0,.805',
        [stops]: colors,
      },
    });
    expect(pixel(190, 25)).toEqual(RED);
    expect(pixel(25, 55)).toEqual(GREEN);
    expect(pixel(190, 55)).toEqual(GREEN);
    expect(pixel(25, 110)).toEqual(BLUE);
  });

  it('projects onto a diagonal between the scaled endpoints of a non-square box', () => {
    const { pixel } = render({ LinearGradientBrush: { [stops]: colors } });
    // These are on the same band: the normal in box coordinates is (200, 100).
    near(pixel(60, 45), GREEN);
    near(pixel(70, 25), GREEN);
    near(pixel(109, 69), [0, 171, 84, 255]);
  });

  it('uses box-local units in Absolute mapping while the shared border clips the gradient', () => {
    const { pixel } = render(
      {
        LinearGradientBrush: {
          '@MappingMode': 'Absolute',
          '@StartPoint': '20.5,0',
          '@EndPoint': '100.5,0',
          [stops]: colors,
        },
      },
      { BorderStyle: { BorderLeft: 35, BorderColor: '#FFFFFFFF' } },
    );
    expect(pixel(35, 70)).toEqual([255, 255, 255, 255]);
    expect(pixel(50, 70)).toEqual(GREEN);
    expect(pixel(125, 70)).toEqual(BLUE);
  });

  it('fades the brush, not its background or border, and exposes the background at a transparent stop', () => {
    const { pixel } = render(
      {
        LinearGradientBrush: {
          '@StartPoint': '.1025,0',
          '@EndPoint': '.9025,0',
          '@Opacity': '.5',
          [stops]: {
            GradientStop: [
              { '@Offset': '0', '@Color': '#FFFF0000' },
              { '@Offset': '1', '@Color': '#00FF0000' },
            ],
          },
        },
      },
      { BackgroundColor: '#FF0000FF', BorderStyle: { BorderTop: 4, BorderColor: '#FF00FF00' } },
    );
    near(pixel(25, 70), [128, 0, 127, 255]);
    near(pixel(110, 70), [64, 0, 191, 255]);
    expect(pixel(205, 70)).toEqual(BLUE);
    expect(pixel(25, 21)).toEqual(GREEN);
  });

  it('turns the whole gradient clockwise with the item around its centre', () => {
    const { pixel } = render(
      {
        LinearGradientBrush: {
          '@StartPoint': '.205,0',
          '@EndPoint': '.805,0',
          [stops]: colors,
        },
      },
      { Left: 60, Top: 50, Width: 100, Height: 40, Rotation: 90 },
    );
    expect(pixel(110, 30)).toEqual(RED);
    expect(pixel(110, 55)).toEqual(GREEN);
    expect(pixel(110, 110)).toEqual(BLUE);
    expect(pixel(70, 70)).toEqual(BLACK);
  });

  it('paints a single stop over the whole box and leaves a zero-stop brush empty', () => {
    const one = render({
      LinearGradientBrush: { [stops]: { GradientStop: greenStop } },
    });
    expect(one.warnings).toEqual([]);
    expect(one.pixel(11, 21)).toEqual(GREEN);
    expect(one.pixel(208, 118)).toEqual(GREEN);
    const empty = render({ LinearGradientBrush: {} }, { BackgroundColor: '#FF0000FF' });
    expect(empty.warnings).toEqual([]);
    expect(empty.pixel(11, 21)).toEqual(BLUE);
  });

  it('paints a solid brush with colour alpha and brush opacity', () => {
    const { pixel, warnings } = render({
      SolidColorBrush: { '@Color': '#80FF0000', '@Opacity': '.5' },
    });
    expect(warnings).toEqual([]);
    near(pixel(105, 70), [64, 0, 0, 255]);
  });

  it.each([
    [
      { LinearGradientBrush: { '@SpreadMethod': 'Reflect', [stops]: colors } },
      'unsupported spread method Reflect',
    ],
    [
      { LinearGradientBrush: { '@SpreadMethod': 'Repeat', [stops]: colors } },
      'unsupported spread method Repeat',
    ],
    [{ RadialGradientBrush: {} }, 'unsupported brush type RadialGradientBrush'],
    [{ LinearGradientBrush: { '@StartPoint': '?', [stops]: colors } }, 'invalid @StartPoint'],
    [undefined, 'missing or invalid brush'],
  ])('shows a placeholder and warning for %j', (color, reason) => {
    const { pixel, warnings } = render(color);
    expect(warnings).toEqual([expect.stringContaining(`has an unsupported Color: ${reason}`)]);
    expect(warnings[0]).toContain('test brush');
    expect(pixel(10, 70)).toEqual([255, 0, 255, 255]);
    expect(pixel(110, 70)).toEqual(BLACK);
  });
});
