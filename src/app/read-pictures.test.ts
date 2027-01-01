import { afterEach, describe, expect, it, vi } from 'vitest';
import { jpgHeaders, png } from '../model/test-fixtures/pictures';
import { readPictures } from './read-pictures';

const file = (name: string, bytes: Uint8Array) => new File([new Uint8Array(bytes)], name);

describe('readPictures', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('takes what can be drawn, and says why not and which are very large', async () => {
    const hollow = jpgHeaders(8, 8);
    // The browser's decoder, which has nothing to draw in headers alone.
    vi.stubGlobal('createImageBitmap', async (blob: Blob) => {
      if (blob.size === hollow.length) throw new Error('broken');
      return Promise.resolve({ close: () => undefined });
    });
    const { images, messages } = await readPictures([
      file('empty.png', new Uint8Array()),
      file('hollow.jpg', hollow),
      file('wide.png', png(4097, 1)),
      file('logo.png', png(8, 4)),
    ]);
    expect(images.map(({ name }) => name)).toEqual(['wide.png', 'logo.png']);
    expect(messages).toEqual([
      '“empty.png” is empty.',
      '“hollow.jpg” cannot be read: the browser cannot draw it.',
      expect.stringContaining('“wide.png” is very large'),
    ]);
  });
});
