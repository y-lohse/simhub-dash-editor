import { createCanvas, loadImage, type Canvas, type Image } from '@napi-rs/canvas';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  ITEM_ID,
  type ButtonItem,
  type ButtonItemProps,
  type Item,
  type Screen,
} from '../model/dashboard';
import { pressedKey } from './button-item';
import type { LoadedImage } from './images';
import { buttonAtPoint } from './item-outlines';
import { renderScreen, type ScreenAssets } from './render-screen';
import { createTestSurface } from './test-fixtures/create-test-surface';
import { NO_WIDGETS } from './test-fixtures/no-widgets';

const BLACK = [0, 0, 0, 255];
const RED = [255, 0, 0, 255];
const BLUE = [0, 0, 255, 255];
const GREEN = [0, 255, 0, 255];
const WHITE = [255, 255, 255, 255];
const MAGENTA = [255, 0, 255, 255];

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';
const BASE = { width: 200, height: 100 };

async function solid(colour: string): Promise<LoadedImage<Image>> {
  const canvas = createCanvas(10, 10);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, 10, 10);
  return {
    bitmap: await loadImage(canvas.toBuffer('image/png')),
    size: { width: 10, height: 10 },
  };
}

let images: ReadonlyMap<string, LoadedImage<Image>>;
beforeAll(async () => {
  images = new Map([
    ['red', await solid('#ff0000')],
    ['blue', await solid('#0000ff')],
  ]);
});

/** A green-backed 100 × 60 button at 20,20 with a red image. */
function button(props: Partial<ButtonItemProps> = {}, id = 1): ButtonItem {
  return {
    [ITEM_ID]: id,
    kind: 'ButtonItem',
    props: {
      $type: `${MODELS}.ButtonItem, SimHub.Plugins`,
      Name: 'button',
      Visible: true,
      Left: 20,
      Top: 20,
      Width: 100,
      Height: 60,
      BackgroundColor: '#FF00FF00',
      Image: 'red',
      PressedOpacity: 50,
      DisabledOpacity: 20,
      ...props,
    },
  };
}

function block(Left: number, colour = '#FFFFFFFF', Width = 20): Item {
  return {
    kind: 'RectangleItem',
    props: {
      $type: `${MODELS}.RectangleItem, SimHub.Plugins`,
      Visible: true,
      Left,
      Top: 0,
      Width,
      Height: 20,
      BackgroundColor: colour,
    },
  };
}

function render(items: Item[], pressed?: string) {
  const ctx = createCanvas(BASE.width, BASE.height).getContext('2d');
  const assets: ScreenAssets<Image | Canvas> = {
    fonts: { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() },
    images,
    ...NO_WIDGETS,
    createSurface: createTestSurface,
    ...(pressed === undefined ? {} : { pressed: new Set([pressed]) }),
  };
  const { warnings } = renderScreen(
    ctx,
    BASE,
    { BaseWidth: BASE.width, BaseHeight: BASE.height, BackgroundColor: '#FF000000' },
    { BackgroundColor: '#FF000000', Items: items },
    assets,
  );
  const pixel = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data];
  return { pixel, warnings };
}

/** The button drawn alone, `held` or not: a pixel of its image, and one of its child. */
function look(props: Partial<ButtonItemProps>, held = false) {
  const item = button({ Childrens: [block(10)], ...props });
  const { pixel, warnings } = render([item], held ? pressedKey(item, '0') : undefined);
  return { image: pixel(90, 70), child: pixel(40, 30), warnings };
}

describe('ButtonItem looks', () => {
  it('draws the image over the background, and the items over both', () => {
    expect(look({})).toEqual({ image: RED, child: WHITE, warnings: [] });
    expect(look({ Image: 'None' }).image).toEqual(GREEN);
  });

  it('fades the image and the items to PressedOpacity while held, over the background', () => {
    expect(look({}, true)).toMatchObject({
      image: [128, 126, 0, 255],
      child: [128, 255, 128, 255],
    });
  });

  it('fades them as one picture, a child hiding the image under it', () => {
    // A white child over the red image: none of the red comes through it.
    const item = button({ IsEnabled: false, Childrens: [block(40)] });
    expect(render([item]).pixel(70, 30)).toEqual([51, 255, 51, 255]);
    expect(render([item]).pixel(70, 70)).toEqual([51, 203, 0, 255]);
  });

  it('keeps the background and the border unfaded', () => {
    const item = button({
      IsEnabled: false,
      BorderStyle: { BorderColor: '#FFFF00FF', BorderTop: 6, BorderLeft: 6 },
    });
    const { pixel } = render([item]);
    expect(pixel(22, 50)).toEqual(MAGENTA);
    expect(pixel(30, 50)).toEqual(GREEN);
  });

  it('shows PressedImage while held, faded too', () => {
    expect(look({ PressedImage: 'blue' }, true).image).toEqual([0, 126, 128, 255]);
    expect(look({ PressedImage: 'blue', PressedOpacity: 100 }, true).image).toEqual(BLUE);
    expect(look({ PressedImage: 'blue' }).image).toEqual(RED);
    expect(look({ PressedImage: 'None', PressedOpacity: 100 }, true).image).toEqual(RED);
  });

  it('fades the image to DisabledOpacity when IsEnabled is false, and does not react', () => {
    const expected = { image: [51, 203, 0, 255], child: [51, 255, 51, 255] };
    expect(look({ IsEnabled: false, PressedImage: 'blue' })).toMatchObject(expected);
    expect(look({ IsEnabled: false, PressedImage: 'blue' }, true)).toMatchObject(expected);
  });

  it('has 100 % pressed and 50 % disabled without the keys', () => {
    const without = (props: Partial<ButtonItemProps>, held: boolean) => {
      const item = button(props);
      delete item.props.PressedOpacity;
      delete item.props.DisabledOpacity;
      return render([item], held ? pressedKey(item, '0') : undefined).pixel(90, 70);
    };
    expect(without({}, true)).toEqual(RED);
    expect(without({ IsEnabled: false }, false)).toEqual([128, 126, 0, 255]);
  });

  it('fades as a whole with Opacity, on top of the look', () => {
    expect(look({ Opacity: 50 })).toMatchObject({
      image: [128, 0, 0, 255],
      child: [128, 128, 128, 255],
    });
    // Half of the half red, half green of the pressed look.
    expect(look({ Opacity: 50 }, true).image).toEqual([64, 63, 0, 255]);
  });

  it('holds only the button held, not one numbered alike on another layer screen', () => {
    const item = button();
    expect(render([item], pressedKey(button({}, 2), '0')).pixel(90, 70)).toEqual(RED);
    expect(render([item], pressedKey(item, '1')).pixel(90, 70)).toEqual(RED);
  });
});

describe('ButtonItem contents', () => {
  it('lays its items out in a row, relative to it and clipped to it', () => {
    const item = button({
      Image: 'None',
      ChildsPositioning: 2,
      Childrens: [block(0), block(0, '#FF0000FF'), block(0, '#FFFF0000', 200)],
    });
    const { pixel } = render([item]);
    expect(pixel(25, 25)).toEqual(WHITE);
    expect(pixel(45, 25)).toEqual(BLUE);
    expect(pixel(65, 25)).toEqual(RED);
    expect(pixel(119, 25)).toEqual(RED);
    expect(pixel(121, 25)).toEqual(BLACK);
    expect(pixel(45, 45)).toEqual(GREEN);
  });
});

describe('ButtonItem images', () => {
  it("takes the image's size times AutoSizeScale with AutoSize", () => {
    const { pixel } = render([button({ AutoSize: true, AutoSizeScale: 3, Image: 'red' })]);
    expect(pixel(49, 49)).toEqual(RED);
    expect(pixel(51, 25)).toEqual(BLACK);
    expect(pixel(25, 51)).toEqual(BLACK);
  });

  it('keeps the proportions of the image, centred in the box', () => {
    // A square image in 100 × 60: 60 × 60 from x 40.
    const { pixel } = render([button()]);
    expect([pixel(38, 50), pixel(41, 21), pixel(98, 78), pixel(101, 50)]).toEqual([
      GREEN,
      RED,
      RED,
      GREEN,
    ]);
  });

  it('marks the box of an image that comes with SimHub, and says so', () => {
    const { pixel, warnings } = render([button({ Image: 'library:Icons\\Arrow.png' })]);
    expect(pixel(20, 60)).toEqual(MAGENTA);
    expect(pixel(90, 70)).toEqual(GREEN);
    expect(warnings).toEqual([
      'ButtonItem "button" shows "library:Icons\\Arrow.png", an image that comes with SimHub and is not in the dashboard, so only its box is marked.',
    ]);
  });

  it('marks and reports an image the dashboard does not have', () => {
    const { pixel, warnings } = render([button({ Image: 'gone' })]);
    expect(pixel(20, 60)).toEqual(MAGENTA);
    expect(warnings).toHaveLength(1);
  });
});

describe('buttonAtPoint', () => {
  const at = (screens: Screen[], x: number, y: number) =>
    buttonAtPoint(
      BASE,
      screens.map((screen) => ({ screen, ...NO_WIDGETS })),
      { ...NO_WIDGETS, images },
      { x, y },
    )?.key ?? null;
  const inside = { x: 30, y: 30 };

  it('finds a button under what is drawn over it, and its items as its own', () => {
    const item = button({ Childrens: [block(0)] });
    const screen = { Items: [item, block(20, '#FFFFFFFF', 100)] };
    expect(at([screen], inside.x, inside.y)).toBe(pressedKey(item, '0'));
    expect(at([screen], 150, 30)).toBeNull();
  });

  it('finds a button up to the edge of the screen only', () => {
    const item = button({ Left: -20 });
    expect(at([{ Items: [item] }], 5, 30)).toBe(pressedKey(item, '0'));
    expect(at([{ Items: [item] }], -5, 30)).toBeNull();
  });

  it('takes the frontmost button, of the screen drawn last', () => {
    const [under, over] = [button({}, 1), button({}, 2)];
    expect(at([{ Items: [under, over] }], 30, 30)).toBe(pressedKey(over, '1'));
    expect(at([{ Items: [over] }, { Items: [under] }], 30, 30)).toBe(pressedKey(under, '0'));
  });

  it('gives nothing for a disabled button, and passes through a hidden one', () => {
    const under = button({}, 1);
    expect(at([{ Items: [under, button({ IsEnabled: false }, 2)] }], 30, 30)).toBeNull();
    expect(at([{ Items: [under, button({ Visible: false }, 2)] }], 30, 30)).toBe(
      pressedKey(under, '0'),
    );
  });

  it('says which buttons a click toggles', () => {
    const toggles = (ButtonStyle: number) =>
      buttonAtPoint(
        BASE,
        [{ screen: { Items: [button({ ButtonStyle })] }, ...NO_WIDGETS }],
        { ...NO_WIDGETS, images },
        inside,
      )?.toggle;
    expect([toggles(0), toggles(1)]).toEqual([false, true]);
  });

  // So that a toggle button clicked in one place is not pressed in the others.
  it('names each copy of a layer and each instance of a widget apart', () => {
    const $type = <Kind extends string>(kind: Kind) => `${MODELS}.${kind}, SimHub.Plugins` as const;
    const repeated: Item = {
      kind: 'Layer',
      props: {
        $type: $type('Layer'),
        Repetitions: 1,
        RepeatTopOffset: 0,
        RepeatLeftOffset: 100,
        Childrens: [button({ Left: 0, Top: 0, Width: 20, Height: 20 })],
      },
    };
    const instance = (Left: number): Item => ({
      kind: 'WidgetItem',
      props: {
        $type: $type('WidgetItem'),
        Left,
        Top: 40,
        Width: 20,
        Height: 20,
        FileName: 'Widget.djson',
        InitialScreenIndex: 0,
      },
    });
    const widgets = new Map([
      [
        'widget.djson',
        {
          dashboard: {
            BaseWidth: 20,
            BaseHeight: 20,
            Screens: [{ Items: [button({ Left: 0, Top: 0, Width: 20, Height: 20 })] }],
          },
          images,
        },
      ],
    ]);
    const screen = { Items: [repeated, instance(0), instance(100)] };
    const key = (x: number, y: number) =>
      buttonAtPoint(BASE, [{ screen, ...NO_WIDGETS }], { ...NO_WIDGETS, widgets, images }, { x, y })
        ?.key;
    const keys = [key(10, 10), key(110, 10), key(10, 50), key(110, 50)];
    expect(keys).not.toContain(undefined);
    expect(new Set(keys).size).toBe(4);
  });

  it('goes into groups and buttons', () => {
    const nested = button({ Left: 10, Top: 10, Width: 20, Height: 20 }, 2);
    const item = button({ Childrens: [nested] });
    expect(at([{ Items: [item] }], 35, 35)).toBe(pressedKey(nested, '0.0'));
    expect(at([{ Items: [item] }], 90, 70)).toBe(pressedKey(item, '0'));
  });
});
