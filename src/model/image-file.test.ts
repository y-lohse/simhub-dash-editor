import { readdirSync, readFileSync } from 'node:fs';
import { strToU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { parseDjson } from './parse-djson';
import { readImageFile, svgForDrawing, withoutOrientation } from './image-file';
import { jpgHeaders, png, svg } from './test-fixtures/pictures';

const size = (bytes: Uint8Array) => {
  const read = readImageFile(bytes);
  if (!read.ok) throw new Error(read.reason);
  return [read.image.extension, read.image.size.width, read.image.size.height];
};

const refusal = (bytes: Uint8Array) => {
  const read = readImageFile(bytes);
  return read.ok ? null : read.reason;
};

describe('a PNG', () => {
  // docs/format/package.md, "Images": the sizes SimHub wrote for these pixels and resolutions.
  it('is sized in 1/96 inch from its pHYs chunk, rounded down', () => {
    // Revision Endurance's "engine", 424 × 306 px at 72 dpi.
    expect(size(png(424, 306, { perMetre: 2835 }))).toEqual(['.png', 565, 407]);
    // "96 dpi" is 3780 px/m, a touch over 96, so SimHub writes a unit less than the pixels.
    expect(size(png(200, 200, { perMetre: 3780 }))).toEqual(['.png', 199, 199]);
    // UC-10's "triplehero1280x480", 300 dpi.
    expect(size(png(1280, 480, { perMetre: 11811 }))).toEqual(['.png', 409, 153]);
    expect(size(png(64, 32))).toEqual(['.png', 64, 32]);
  });

  it('is refused when cut short', () => {
    expect(refusal(png(8, 8).subarray(0, 40))).toBe(
      'cannot be read: it is a damaged or incomplete PNG file',
    );
  });
});

describe('a JPG', () => {
  it('takes its JFIF density, per inch or per centimetre', () => {
    // A public dashboard's "bk_nurb01": 1331 × 610 at 94 dpi, written as 1359 × 622.
    expect(size(jpgHeaders(1331, 610, { jfif: [1, 94, 94] }))).toEqual(['.jpg', 1359, 622]);
    // Another's "Carbon-Fiber-Texture-1": 118 per cm, written as 347 × 236.
    expect(size(jpgHeaders(1084, 737, { jfif: [2, 118, 118] }))).toEqual(['.jpg', 347, 236]);
  });

  it('takes its pixels without a density, or with one that only gives their shape', () => {
    expect(size(jpgHeaders(640, 480))).toEqual(['.jpg', 640, 480]);
    expect(size(jpgHeaders(1920, 1080, { jfif: [0, 1, 1] }))).toEqual(['.jpg', 1920, 1080]);
    expect(size(jpgHeaders(680, 680, { jfif: [1, 0, 0] }))).toEqual(['.jpg', 680, 680]);
  });

  it('takes the EXIF resolution without a JFIF one', () => {
    expect(size(jpgHeaders(720, 360, { exif: { dpi: 72 } }))).toEqual(['.jpg', 960, 480]);
  });

  it('is sized as stored, whatever its EXIF orientation', () => {
    expect(size(jpgHeaders(40, 20, { exif: { orientation: 6 } }))).toEqual(['.jpg', 40, 20]);
  });

  it('loses the orientation on its way to the browser only', () => {
    const turned = jpgHeaders(40, 20, { exif: { orientation: 6 } });
    const given = new Uint8Array(turned);
    expect(withoutOrientation(turned)).toEqual(jpgHeaders(40, 20, { exif: { orientation: 1 } }));
    expect(turned).toEqual(given);
    const upright = jpgHeaders(40, 20, { exif: { orientation: 1 } });
    expect(withoutOrientation(upright)).toBe(upright);
  });

  it('is refused without its end', () => {
    const whole = jpgHeaders(8, 8);
    expect(refusal(whole.subarray(0, whole.length - 2))).toContain('damaged or incomplete JPG');
  });
});

describe('an SVG', () => {
  const root = (attributes: string) =>
    svg(`<svg xmlns="http://www.w3.org/2000/svg" ${attributes}><rect/></svg>`);

  it('takes its width and height, in any unit, else its viewBox', () => {
    expect(size(root('width="24" height="16px"'))).toEqual(['.svg', 24, 16]);
    expect(size(root('width="1in" height="36pt"'))).toEqual(['.svg', 96, 48]);
    expect(size(root('viewBox="0 0 50.5 20"'))).toEqual(['.svg', 50, 20]);
    expect(size(root('width="100%" height="100%" viewBox="0,0,40,20"'))).toEqual(['.svg', 40, 20]);
    expect(size(root('width="80" viewBox="0 0 40 20"'))).toEqual(['.svg', 80, 40]);
    expect(size(root(''))).toEqual(['.svg', 300, 150]);
  });

  it('is found behind a declaration, comments and a doctype, by content alone', () => {
    const file = `\ufeff<?xml version="1.0"?>\n<!-- <html> -->\n<!DOCTYPE svg [<!ENTITY a "b">]>\n<svg width="2" height="3"/>`;
    expect(size(svg(file))).toEqual(['.svg', 2, 3]);
  });

  it('is given a size and a viewBox for drawing', () => {
    expect(svgForDrawing(root('width="1in" height="48" id="a"'))).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" id="a" width="96" height="48" viewBox="0 0 96 48"><rect/></svg>',
    );
    expect(
      svgForDrawing(svg("<?xml version='1.0' encoding='utf-16'?><svg viewBox='0 0 4 2'/>")),
    ).toBe('<svg width="4" height="2" viewBox="0 0 4 2"/>');
    expect(svgForDrawing(png(1, 1))).toBeNull();
  });
});

describe('a file that is not taken', () => {
  it('says why, whatever its name', () => {
    expect(refusal(new Uint8Array())).toBe('is empty');
    expect(refusal(strToU8('GIF89a...'))).toBe('is not a PNG, JPG or SVG image');
    expect(refusal(strToU8('<html><svg/></html>'))).toBe('is not a PNG, JPG or SVG image');
  });
});

describe('the sizes SimHub wrote', () => {
  const folders = ['fixtures/regression', 'fixtures/to-confirm'];
  const corpus = 'fixtures/revision-endurance/Revision Endurance';

  it.each([...folders, corpus])('are what the editor writes for %s', (folder) => {
    const names = readdirSync(folder).filter((name) => name.endsWith('.djson'));
    let checked = 0;
    for (const name of names) {
      if (!readdirSync(folder).includes(`${name}.ressources`)) continue;
      const entries = unzipSync(readFileSync(`${folder}/${name}.ressources`));
      const parsed = parseDjson(readFileSync(`${folder}/${name}`), name);
      if (!parsed.ok) throw new Error(parsed.error.message);
      for (const { Name, Extension, Width, Height } of parsed.value.Images ?? []) {
        const bytes = entries[`${Name ?? ''}${Extension ?? ''}`];
        // The one SimHub wrote in pixels (docs/format/package.md).
        if (bytes === undefined || Width === undefined || Name === 'spoiler-icon') continue;
        expect(size(bytes), Name).toEqual([Extension, Width, Height]);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
