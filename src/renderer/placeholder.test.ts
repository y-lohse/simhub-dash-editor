import { createCanvas, type Canvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import type { Item } from '../model/dashboard';
import { renderScreen, type ScreenAssets } from './render-screen';
import { createTestSurface } from './test-fixtures/create-test-surface';
import { NO_WIDGETS } from './test-fixtures/no-widgets';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';
const SIZE = { width: 60, height: 40 };
const shared = { Visible: true, Left: 10, Top: 10, Width: 40, Height: 20 };

const cases: [string, Item][] = [
  ['an unknown item', { kind: 'Opaque', props: { ...shared, $type: `${MODELS}.New, X` } }],
  [
    'a missing image',
    {
      kind: 'ImageItem',
      props: { ...shared, $type: `${MODELS}.ImageItem, SimHub.Plugins`, Image: 'gone' },
    },
  ],
  ...['gone', 'library:Arrow.png'].map((Image): [string, Item] => [
    `a button's image ${Image}`,
    {
      kind: 'ButtonItem',
      props: { ...shared, $type: `${MODELS}.ButtonItem, SimHub.Plugins`, Image },
    },
  ]),
  [
    'an unreadable gradient',
    {
      kind: 'GradientItem',
      props: { ...shared, $type: `${MODELS}.GradientItem, SimHub.Plugins`, Color: { Odd: {} } },
    },
  ],
  [
    'a missing widget',
    {
      kind: 'WidgetItem',
      props: { ...shared, $type: `${MODELS}.WidgetItem, SimHub.Plugins`, FileName: 'Gone.djson' },
    },
  ],
];

/** The colours other than the black background, and the warnings. */
function draw(item: Item, placeholders?: false) {
  const ctx = createCanvas(SIZE.width, SIZE.height).getContext('2d');
  const assets: ScreenAssets<Canvas> = {
    fonts: { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() },
    images: new Map(),
    ...NO_WIDGETS,
    createSurface: createTestSurface,
    ...(placeholders === undefined ? {} : { placeholders }),
  };
  const screen = { BackgroundColor: '#FF000000', Items: [item] };
  const { warnings } = renderScreen(ctx, SIZE, { BackgroundColor: '#FF000000' }, screen, assets);
  const { data } = ctx.getImageData(0, 0, SIZE.width, SIZE.height);
  return { marked: data.some((value, i) => i % 4 !== 3 && value > 0), warnings };
}

describe('placeholders', () => {
  it.each(cases)('mark %s, and are left out of a preview picture', (_, item) => {
    const onCanvas = draw(item);
    expect(onCanvas.marked).toBe(true);
    expect(draw(item, false)).toEqual({ marked: false, warnings: onCanvas.warnings });
  });
});
