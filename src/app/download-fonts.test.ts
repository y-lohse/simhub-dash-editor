import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadFonts } from './download-fonts';
import { fontOptions } from './font-options';
import { parseCatalogue, parseFamily } from './google-fonts';

const recorded = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../../e2e/fixtures/google-fonts/${name}`, import.meta.url)));

const [font = null] = parseCatalogue([
  {
    id: 'turret-road',
    family: 'Turret Road',
    subsets: ['latin'],
    weights: [400, 700],
    styles: ['normal'],
    category: 'display',
    license: 'OFL-1.1',
  },
]);
const options = fontOptions(parseFamily(new TextDecoder().decode(recorded('turretroad.pb'))), []);
const ticked = new Set(['TurretRoad-Regular.ttf', 'TurretRoad-Bold.ttf']);

describe('downloadFonts', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'FontFace',
      class {
        load() {
          return Promise.resolve(this);
        }
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  /** Answers with the recorded files, and with `bold` for the Bold one. */
  const answer = (bold: () => Response) => {
    vi.stubGlobal('fetch', (url: string) => {
      const name = url.slice(url.lastIndexOf('/') + 1);
      if (name === 'TurretRoad-Bold.ttf') return Promise.resolve(bold());
      const file = name === 'OFL.txt' ? 'turretroad-OFL.txt' : name;
      return Promise.resolve(new Response(recorded(file)));
    });
  };
  const download = (signal = new AbortController().signal) =>
    downloadFonts(font, options, ticked, signal, () => undefined);

  it('gives the files of every ticked weight, with the licence', async () => {
    answer(() => new Response(recorded('TurretRoad-Bold.ttf')));
    const change = await download();
    expect(change.add.map(({ path }) => path)).toEqual([
      'TurretRoad-Regular.ttf',
      'TurretRoad-Bold.ttf',
    ]);
    expect(change.licence).toEqual({ kind: 'OFL', bytes: recorded('turretroad-OFL.txt') });
  });

  it('gives nothing when one file fails', async () => {
    answer(() => new Response('<p>Sign in to the Wi-Fi'));
    await expect(download()).rejects.toThrow(
      '“Bold” could not be added, so nothing was changed. “TurretRoad-Bold.ttf” is not a font',
    );
  });

  it('gives nothing once the chooser was closed', async () => {
    const controller = new AbortController();
    answer(() => {
      controller.abort();
      return new Response(recorded('TurretRoad-Bold.ttf'));
    });
    await expect(download(controller.signal)).rejects.toThrow(/abort/i);
  });
});
