import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { NEW_ITEMS, newItem, type NewItemKind } from '../model/new-items';
import { renderScreen } from './render-screen';
import { createTestSurface } from './test-fixtures/create-test-surface';
import { NO_WIDGETS } from './test-fixtures/no-widgets';

// An image without a picture draws nothing, as in SimHub; the editor marks it on its own canvas.
const DRAWN = Object.keys(NEW_ITEMS).filter(
  (kind): kind is NewItemKind => kind in NEW_ITEMS && kind !== 'ImageItem',
);

/** How many pixels of a new item of `kind` differ from the background it is drawn on. */
function marked(kind: NewItemKind, background: string): number {
  const size = NEW_ITEMS[kind].size;
  const base = { width: size.width + 20, height: size.height + 20 };
  const canvas = createCanvas(base.width, base.height);
  const item = newItem(kind, kind, { left: 10, top: 10, ...size }, false);
  renderScreen(
    canvas.getContext('2d'),
    base,
    { BackgroundColor: background },
    { BackgroundColor: '#00FFFFFF', Items: [item] },
    {
      fonts: { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() },
      images: new Map(),
      ...NO_WIDGETS,
      createSurface: createTestSurface,
    },
  );
  const { data } = canvas.getContext('2d').getImageData(0, 0, base.width, base.height);
  const [red = 0, green = 0, blue = 0] = data;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    const difference =
      Math.abs((data[i] ?? 0) - red) +
      Math.abs((data[i + 1] ?? 0) - green) +
      Math.abs((data[i + 2] ?? 0) - blue);
    if (difference > 150) count++;
  }
  return count;
}

describe('a new item', () => {
  it.each(DRAWN)('%s is seen on a dark and on a light background', (kind) => {
    expect(marked(kind, '#FF000000')).toBeGreaterThan(200);
    expect(marked(kind, '#FFFFFFFF')).toBeGreaterThan(200);
  });
});
