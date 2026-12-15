import { readFileSync } from 'node:fs';
import { loadImage } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import type { DashboardFile } from '../model/dashboard';
import { loadImages } from './images';

const png = new Uint8Array(readFileSync(new URL('./test-fixtures/image-4x2.png', import.meta.url)));

function file(images: DashboardFile['images'], descriptors: DashboardFile['dashboard']['Images']) {
  return {
    fileName: 'dash.djson',
    dashboard: { Images: descriptors },
    metadata: null,
    images,
  } satisfies DashboardFile;
}

describe('loadImages', () => {
  it('decodes each described image from its <Name><Extension> entry, keyed by Name, with its Width and Height', async () => {
    const loaded = await loadImages(
      file(
        [
          { path: 'arrow.png', bytes: png },
          { path: 'undescribed.png', bytes: png },
          { path: 'unsized.png', bytes: png },
        ],
        [
          { Name: 'arrow', Extension: '.png', Width: 5, Height: 3 },
          { Name: 'unsized', Extension: '.png', Width: 5 },
        ],
      ),
      (bytes) => loadImage(bytes),
    );
    expect([...loaded.images.keys()]).toEqual(['arrow', 'unsized']);
    const arrow = loaded.images.get('arrow');
    expect([arrow?.bitmap.width, arrow?.bitmap.height]).toEqual([4, 2]);
    expect(arrow?.size).toEqual({ width: 5, height: 3 });
    expect(loaded.images.get('unsized')?.size).toBeNull();
    expect(loaded.warnings).toEqual([]);
  });

  it('warns about an image that cannot be decoded and keeps the others', async () => {
    const loaded = await loadImages(
      file(
        [
          { path: 'broken.png', bytes: new Uint8Array([1, 2, 3]) },
          { path: 'ok.png', bytes: png },
        ],
        [
          { Name: 'broken', Extension: '.png' },
          { Name: 'ok', Extension: '.png' },
        ],
      ),
      (bytes) => loadImage(bytes),
    );
    expect([...loaded.images.keys()]).toEqual(['ok']);
    expect(loaded.warnings).toEqual([
      'dash.djson: image "broken" cannot be decoded (Error: Unsupported image type); items showing it are drawn as placeholders.',
    ]);
  });

  it('skips, without warning, what import already reported: no <Name><Extension> entry, no Name or Extension, no .ressources', async () => {
    const decode = (bytes: Uint8Array) => loadImage(bytes);
    const descriptors = [
      { Name: 'gone', Extension: '.png' },
      { Name: 'other', Extension: '.jpg' },
      { Name: 'ok' },
      { Extension: '.png' },
    ];
    const entries = [
      { path: 'other.png', bytes: png },
      { path: 'ok', bytes: png },
      { path: '.png', bytes: png },
    ];
    for (const loaded of [
      await loadImages(file(entries, descriptors), decode),
      await loadImages(file(null, descriptors), decode),
      await loadImages(file(entries, undefined), decode),
    ]) {
      expect(loaded.images.size).toBe(0);
      expect(loaded.warnings).toEqual([]);
    }
  });
});
