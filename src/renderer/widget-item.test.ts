import { createCanvas, type Canvas, type Image } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import type { Dashboard, Item, Screen, WidgetItemProps } from '../model/dashboard';
import { drawScreen } from './draw-screen';
import type { ScreenAssets } from './render-screen';

const BLACK = [0, 0, 0, 255];
const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const MAGENTA = [255, 0, 255, 255];
const dashboard = { BaseWidth: 120, BaseHeight: 100, BackgroundColor: '#FF000000' };
const fonts = { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() };

function widget(props: Partial<WidgetItemProps> = {}): Item {
  return {
    kind: 'WidgetItem',
    props: {
      $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.WidgetItem, SimHub.Plugins',
      Name: 'embedded',
      Visible: true,
      FileName: 'child.djson',
      InitialScreenIndex: 0,
      AutoSize: true,
      Left: 20,
      Top: 10,
      Width: 60,
      Height: 50,
      ...props,
    },
  };
}

function rectangle(color: string, Left: number, Top: number, Width: number, Height: number): Item {
  return {
    kind: 'RectangleItem',
    props: {
      $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.RectangleItem, SimHub.Plugins',
      Visible: true,
      BackgroundColor: color,
      Left,
      Top,
      Width,
      Height,
    },
  };
}

function child(...screens: Screen[]): Dashboard {
  return { BaseWidth: 40, BaseHeight: 30, BackgroundColor: '#00000000', Screens: screens };
}

function screen(...items: Item[]): Screen {
  return { BackgroundColor: '#00000000', Items: items };
}

function draw(
  items: Item[],
  files: Record<string, Dashboard>,
  pixelRatio = 1,
  widgetScreens: ScreenAssets<Image | Canvas>['widgetScreens'] = new Map(),
) {
  const canvas = createCanvas(1, 1);
  const assets: ScreenAssets<Image | Canvas> = {
    fonts,
    images: new Map(),
    widgetScreens,
    layerCopies: new Map(),
    layerScreens: { below: [], above: [] },
    widgets: new Map(
      Object.entries(files).map(([name, dashboard]) => [name, { dashboard, images: new Map() }]),
    ),
    createSurface(width, height) {
      const bitmap = createCanvas(width, height);
      return { bitmap, ctx: bitmap.getContext('2d') };
    },
  };
  const { warnings } = drawScreen(canvas, dashboard, screen(...items), assets, pixelRatio);
  const ctx = canvas.getContext('2d');
  return { warnings, pixel: (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data] };
}

const redChild = child(screen(rectangle('#FFFF0000', 0, 0, 40, 30)));

describe('WidgetItem', () => {
  it('draws the computed screen given for its path, at the screen index the live layer chose', () => {
    const pages = child(
      screen(rectangle('#FFFF0000', 0, 0, 40, 30)),
      screen(rectangle('#FF0000FF', 0, 0, 40, 30)),
    );
    const computed = screen(rectangle('#FF00FF00', 0, 0, 40, 30));
    const { pixel, warnings } = draw(
      [widget({ InitialScreenIndex: 5 })],
      { 'child.djson': pages },
      1,
      new Map([['0', { screenIndex: 1, screen: computed }]]),
    );
    expect(warnings).toEqual([]);
    expect(pixel(30, 20)).toEqual(GREEN);
  });

  it('finds the computed screens of instances in layers, groups and other widgets by path', () => {
    const inner = child(screen(rectangle('#FFFF0000', 0, 0, 40, 30)));
    const outer: Dashboard = {
      BaseWidth: 40,
      BaseHeight: 30,
      BackgroundColor: '#00000000',
      Screens: [
        screen(
          rectangle('#FFFF0000', 0, 0, 40, 30),
          widget({ FileName: 'inner.djson', Left: 0, Top: 0 }),
        ),
      ],
    };
    const layer: Item = {
      kind: 'Layer',
      props: {
        $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.Layer, SimHub.Plugins',
        Visible: true,
        Childrens: [rectangle('#FFFF0000', 0, 0, 1, 1), widget({ Left: 0, Top: 60 })],
      },
    };
    const group: Item = {
      kind: 'GroupItem',
      props: {
        $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.GroupItem, SimHub.Plugins',
        Visible: true,
        Left: 60,
        Top: 60,
        Width: 60,
        Height: 40,
        Childrens: [widget({ Left: 0, Top: 0 })],
      },
    };
    const green = screen(rectangle('#FF00FF00', 0, 0, 40, 30));
    const magenta = screen(rectangle('#FFFF00FF', 0, 0, 40, 30));
    const { pixel } = draw(
      [widget({ FileName: 'outer.djson', Left: 0, Top: 0 }), layer, group],
      { 'child.djson': inner, 'inner.djson': inner, 'outer.djson': outer },
      1,
      new Map([
        ['0/1', { screenIndex: 0, screen: green }],
        ['1.1', { screenIndex: 0, screen: magenta }],
        ['2.0', { screenIndex: 0, screen: green }],
      ]),
    );
    expect(pixel(20, 15)).toEqual(GREEN);
    expect(pixel(20, 75)).toEqual(MAGENTA);
    expect(pixel(80, 75)).toEqual(GREEN);
  });

  it('uses the literal screen index and native size at Left/Top with AutoSize true', () => {
    const { pixel, warnings } = draw(
      [
        widget({
          FileName: 'CHILD.DJSON',
          InitialScreenIndex: 1,
          Width: 15,
          Height: 60,
          Bindings: {
            InitialScreenIndex: {
              kind: 'Formula',
              props: { Mode: 2, Formula: { Expression: '0' } },
            },
          },
        }),
      ],
      {
        'child.djson': child(
          screen(rectangle('#FFFF0000', 0, 0, 40, 30)),
          screen(rectangle('#FF00FF00', 0, 0, 55, 45)),
        ),
      },
    );
    expect(warnings).toEqual([]);
    expect(pixel(19, 20)).toEqual(BLACK);
    expect(pixel(20, 20)).toEqual(GREEN);
    expect(pixel(59, 20)).toEqual(GREEN);
    expect(pixel(60, 20)).toEqual(BLACK);
    expect(pixel(30, 9)).toEqual(BLACK);
    expect(pixel(30, 10)).toEqual(GREEN);
    expect(pixel(30, 39)).toEqual(GREEN);
    expect(pixel(30, 40)).toEqual(BLACK);
  });

  it('centres horizontally and starts at Top in a larger fixed box', () => {
    const { pixel, warnings } = draw([widget({ AutoSize: false })], { 'child.djson': redChild });
    expect(warnings).toEqual([]);
    expect(pixel(29, 20)).toEqual(BLACK);
    expect(pixel(30, 20)).toEqual(RED);
    expect(pixel(69, 20)).toEqual(RED);
    expect(pixel(70, 20)).toEqual(BLACK);
    expect(pixel(40, 9)).toEqual(BLACK);
    expect(pixel(40, 10)).toEqual(RED);
    expect(pixel(40, 39)).toEqual(RED);
    expect(pixel(40, 40)).toEqual(BLACK);
  });

  it('clips overflowing widget content to its base even inside a larger fixed box', () => {
    const overflowing = child(screen(rectangle('#FFFF0000', -5, -5, 50, 40)));
    const { pixel, warnings } = draw([widget({ AutoSize: false })], { 'child.djson': overflowing });
    expect(warnings).toEqual([]);
    expect(pixel(29, 20)).toEqual(BLACK);
    expect(pixel(30, 20)).toEqual(RED);
    expect(pixel(69, 20)).toEqual(RED);
    expect(pixel(70, 20)).toEqual(BLACK);
    expect(pixel(40, 39)).toEqual(RED);
    expect(pixel(40, 40)).toEqual(BLACK);
  });

  it('rotates an AutoSize widget around the centre of its native box', () => {
    const { pixel, warnings } = draw([widget({ Rotation: 90 })], { 'child.djson': redChild });
    expect(warnings).toEqual([]);
    // Native centre (40, 25) gives bounds [25, 55) × [5, 45).
    // The written centre (50, 35) would move the rotated widget 20 px right.
    expect(pixel(24, 20)).toEqual(BLACK);
    expect(pixel(25, 20)).toEqual(RED);
    expect(pixel(54, 20)).toEqual(RED);
    expect(pixel(55, 20)).toEqual(BLACK);
    expect(pixel(35, 4)).toEqual(BLACK);
    expect(pixel(35, 5)).toEqual(RED);
    expect(pixel(35, 44)).toEqual(RED);
    expect(pixel(35, 45)).toEqual(BLACK);
  });

  it('centres the native widget before cropping it on both axes in a smaller fixed box', () => {
    const striped = child(
      screen(rectangle('#FFFF0000', 0, 0, 40, 30), rectangle('#FF00FF00', 10, 0, 3, 30)),
    );
    const { pixel, warnings } = draw([widget({ AutoSize: false, Width: 20, Height: 10 })], {
      'child.djson': striped,
    });
    expect(warnings).toEqual([]);
    expect(pixel(19, 15)).toEqual(BLACK);
    expect(pixel(20, 15)).toEqual(GREEN);
    expect(pixel(22, 15)).toEqual(GREEN);
    expect(pixel(23, 15)).toEqual(RED);
    expect(pixel(39, 15)).toEqual(RED);
    expect(pixel(40, 15)).toEqual(BLACK);
    expect(pixel(30, 9)).toEqual(BLACK);
    expect(pixel(30, 10)).toEqual(RED);
    expect(pixel(30, 19)).toEqual(RED);
    expect(pixel(30, 20)).toEqual(BLACK);
  });

  it('composites widget background and translucent content before fading the item', () => {
    const overlay = child(screen(rectangle('#800000FF', 10, 5, 20, 15)));
    const { pixel, warnings } = draw([widget({ Opacity: 50, BackgroundColor: '#FFFF0000' })], {
      'child.djson': overlay,
    });
    expect(warnings).toEqual([]);
    expect(pixel(22, 12)).toEqual([128, 0, 0, 255]);
    const [red, green, blue, alpha] = pixel(35, 18);
    expect(red).toBeGreaterThanOrEqual(63);
    expect(red).toBeLessThanOrEqual(64);
    expect([green, blue, alpha]).toEqual([0, 64, 255]);
    expect(pixel(60, 20)).toEqual(BLACK);
  });

  it('draws a faded one-base-pixel line two sharp device pixels wide at 2×', () => {
    const line = child(screen(rectangle('#FFFF0000', 5.5, 0, 1, 30)));
    const { pixel, warnings } = draw([widget({ Opacity: 50 })], { 'child.djson': line }, 2);
    expect(warnings).toEqual([]);
    expect([50, 51, 52, 53].map((x) => pixel(x, 30))).toEqual([
      BLACK,
      [128, 0, 0, 255],
      [128, 0, 0, 255],
      BLACK,
    ]);
  });

  it('draws nested widgets and does not treat sibling instances as cycles', () => {
    const outer = child(screen(widget({ FileName: 'inner.djson', Left: 5, Top: 6 })));
    const { pixel, warnings } = draw([widget(), widget({ Left: 70 })], {
      'child.djson': outer,
      'inner.djson': redChild,
    });
    expect(warnings).toEqual([]);
    expect(pixel(24, 16)).toEqual(BLACK);
    expect(pixel(25, 16)).toEqual(RED);
    expect(pixel(74, 16)).toEqual(BLACK);
    expect(pixel(75, 16)).toEqual(RED);
  });

  it('draws a placeholder where an indirect cycle re-enters an active widget screen', () => {
    const { pixel, warnings } = draw([widget()], {
      'child.djson': child(screen(widget({ FileName: 'inner.djson', Left: 2, Top: 3 }))),
      'inner.djson': child(
        screen(widget({ FileName: 'CHILD.DJSON', Left: 4, Top: 5, Width: 20, Height: 15 })),
      ),
    });
    expect(warnings).toEqual([expect.stringMatching(/cycle.*CHILD\.DJSON.*screen 0/)]);
    expect(pixel(26, 18)).toEqual(MAGENTA);
    expect(pixel(25, 18)).toEqual(BLACK);
  });

  it.each([
    [{ FileName: 'missing.djson' }, /missing\.djson.*missing/],
    [{ InitialScreenIndex: -1 }, /InitialScreenIndex -1/],
    [{ InitialScreenIndex: 1 }, /InitialScreenIndex 1/],
    [{ InitialScreenIndex: 0.5 }, /InitialScreenIndex 0\.5/],
  ] satisfies [Partial<WidgetItemProps>, RegExp][])(
    'draws a placeholder and warns for %o',
    (props, warning) => {
      const { pixel, warnings } = draw([widget(props)], { 'child.djson': redChild });
      expect(warnings).toEqual([expect.stringMatching(warning)]);
      expect(pixel(20, 10)).toEqual(MAGENTA);
      expect(pixel(19, 10)).toEqual(BLACK);
    },
  );
});
