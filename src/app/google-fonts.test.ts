import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchCatalogue,
  fetchFamily,
  fetchFontFile,
  FontError,
  parseCatalogue,
  parseFamily,
  sampleUrl,
  type CatalogueFont,
} from './google-fonts';

const recorded = (name: string) =>
  readFileSync(new URL(`../../e2e/fixtures/google-fonts/${name}`, import.meta.url));

/** An entry of the catalogue as Fontsource writes it. */
const entry = (change: object = {}) => ({
  id: 'turret-road',
  family: 'Turret Road',
  subsets: ['latin', 'latin-ext'],
  weights: [200, 300, 400, 500, 700, 800],
  styles: ['normal'],
  category: 'display',
  license: 'OFL-1.1',
  type: 'google',
  ...change,
});
const [turret] = parseCatalogue([entry()]);
if (turret === undefined) throw new Error('Not read');
const road: CatalogueFont = turret;

describe('parseCatalogue', () => {
  it('sorts the families, and draws each with the weight nearest to Regular', () => {
    const fonts = parseCatalogue([
      entry(),
      entry({ id: 'buda', family: 'Buda', weights: [300], license: 'OFL-1.1' }),
      entry({ id: 'molle', family: 'Molle', styles: ['italic'], subsets: ['khmer', 'latin'] }),
      entry({ id: 'chenla', family: 'Chenla', subsets: ['khmer'], license: 'Apache-2.0' }),
    ]);
    expect(fonts.map(({ family }) => family)).toEqual(['Buda', 'Chenla', 'Molle', 'Turret Road']);
    expect(fonts.map(sampleUrl).map((url) => url.replace(/^.*fonts\//, ''))).toEqual([
      'buda@latest/latin-300-normal.woff2',
      'chenla@latest/khmer-400-normal.woff2',
      'molle@latest/latin-400-italic.woff2',
      'turret-road@latest/latin-400-normal.woff2',
    ]);
  });

  it.each([
    ['icons', { category: 'icons' }],
    ['an unknown licence', { license: 'MIT' }],
    ['an address in the id', { id: '../../evil' }],
    ['markup in the name', { family: '<img src=x onerror=alert(1)>' }],
    ['a script that is not one', { subsets: ['../x'] }],
    ['no weight', { weights: ['400'] }],
    ['an inherited name as its kind', { category: 'constructor' }],
  ])('leaves out %s', (_, change) => {
    expect(parseCatalogue([entry(change), null, 3, 'x'])).toEqual([]);
  });
});

describe('parseFamily', () => {
  it('reads one file for each weight', () => {
    const files = parseFamily(recorded('turretroad.pb').toString());
    expect(files.map(({ fileName, weights }) => [fileName, ...weights])).toEqual([
      ['TurretRoad-ExtraLight.ttf', 200, 200],
      ['TurretRoad-Light.ttf', 300, 300],
      ['TurretRoad-Regular.ttf', 400, 400],
      ['TurretRoad-Medium.ttf', 500, 500],
      ['TurretRoad-Bold.ttf', 700, 700],
      ['TurretRoad-ExtraBold.ttf', 800, 800],
    ]);
  });

  it('reads one file with all weights', () => {
    expect(parseFamily(recorded('oxanium.pb').toString())).toEqual([
      { fileName: 'Oxanium[wght].ttf', weights: [200, 800], italic: false },
    ]);
  });

  it('leaves out names that are not those of a font file', () => {
    const font = (name: string) =>
      `fonts {\n  style: "italic"\n  weight: 400\n  filename: "${name}"\n}\n`;
    expect(
      parseFamily(
        font('../../x.ttf') + font('a.exe') + font('a b.ttf') + font('A-Italic.ttf') + 'fonts {',
      ),
    ).toEqual([{ fileName: 'A-Italic.ttf', weights: [400, 400], italic: true }]);
  });
});

describe('what goes over the network', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const answer = (respond: (url: string) => Response | Promise<Response>) => {
    const asked = vi.fn(respond);
    vi.stubGlobal('fetch', asked);
    return asked;
  };
  const signal = () => new AbortController().signal;
  const bold = { fileName: 'Turret[wght].ttf', weights: [700, 700], italic: false } as const;

  it('says so without a connection, on an error, and on an answer that is something else', async () => {
    answer(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(fetchCatalogue(signal())).rejects.toThrow(/cannot be reached/);
    answer(() => new Response('', { status: 503 }));
    await expect(fetchCatalogue(signal())).rejects.toThrow(
      'Google Fonts answered with an error (503).',
    );
    answer(() => new Response('<!doctype html><p>Sign in to the Wi-Fi'));
    await expect(fetchCatalogue(signal())).rejects.toThrow(/does not understand/);
    answer(() => new Response('{"error": 1}'));
    await expect(fetchCatalogue(signal())).rejects.toThrow(/does not understand/);
    answer(() => new Response('', { status: 404 }));
    await expect(fetchFamily(road, signal())).rejects.toThrow(/no longer offers “Turret Road”/);
  });

  it('takes a real TrueType font only', async () => {
    const file = new Uint8Array(recorded('TurretRoad-Bold.ttf'));
    const asked = answer(() => new Response(file));
    expect(await fetchFontFile(road, bold, signal())).toEqual(file);
    expect(asked.mock.calls[0]?.[0]).toBe(
      'https://raw.githubusercontent.com/google/fonts/main/ofl/turretroad/Turret%5Bwght%5D.ttf',
    );
    for (const bytes of [
      new TextEncoder().encode('<html>'),
      new Uint8Array(recorded('turret-road.woff2')),
      file.slice(0, 200),
      // A readable font, but not in the form Windows takes.
      Uint8Array.from(file, (byte, i) => 'true'.codePointAt(i) ?? byte),
      new Uint8Array(),
    ]) {
      answer(() => new Response(bytes));
      await expect(fetchFontFile(road, bold, signal())).rejects.toThrow(/not a font the editor/);
    }
  });

  it('rejects with the reason, not with words, when the chooser was closed', async () => {
    const controller = new AbortController();
    answer(() => {
      controller.abort();
      return Promise.reject(new DOMException('Aborted', 'AbortError'));
    });
    const error: unknown = await fetchCatalogue(controller.signal).catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(FontError);
  });
});
