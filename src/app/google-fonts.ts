// What the font chooser reads from the network, and only it: docs/decisions/0032-google-fonts.md.
// Answers are data to check: nothing of them is used as an address, a file name or HTML unchecked.
import type { LicenceKind } from '../model/edit-fonts';
import { fontInfo, isTrueType, type WeightRange } from '../model/font-info';

const CATALOGUE = 'https://api.fontsource.org/v1/fonts?type=google';
const SAMPLES = 'https://cdn.jsdelivr.net/fontsource/fonts';
const REPOSITORY = 'https://raw.githubusercontent.com/google/fonts/main';

/** A server that does not answer is no better than none; font files take as long as they take. */
const PATIENCE = 30_000;

export const KINDS = {
  'sans-serif': 'Sans serif',
  serif: 'Serif',
  display: 'Display',
  handwriting: 'Handwriting',
  monospace: 'Equal width',
} as const;
export type FontKind = keyof typeof KINDS;

/** A family of the catalogue. */
export interface CatalogueFont {
  readonly id: string;
  readonly family: string;
  readonly kind: FontKind;
  readonly licence: keyof typeof LICENCES;
  /** The weight, style and script of the file its name is drawn with. */
  readonly sample: string;
}

const LICENCES = {
  'OFL-1.1': { folder: 'ofl', kind: 'OFL' },
  'Apache-2.0': { folder: 'apache', kind: 'LICENSE' },
  'UFL-1.0': { folder: 'ufl', kind: 'UFL' },
} as const satisfies Record<string, { folder: string; kind: LicenceKind }>;

/** One file of a family: one weight, or all the weights of a variable font. */
export interface GoogleFile {
  readonly fileName: string;
  readonly weights: WeightRange;
  readonly italic: boolean;
}

/** Why something could not be read, in words for the user. */
export class FontError extends Error {}

const UNREACHABLE =
  'Google Fonts cannot be reached. Check the connection. The fonts already in the dashboard keep working.';
const NOT_UNDERSTOOD = 'Google Fonts sent an answer the editor does not understand.';

/** The answer, or null when there is no such file. Aborting rejects with the signal's reason. */
async function get(url: string, signal: AbortSignal): Promise<Response | null> {
  let response: Response;
  try {
    response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch {
    signal.throwIfAborted();
    throw new FontError(UNREACHABLE);
  }
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new FontError(`Google Fonts answered with an error (${String(response.status)}).`);
  }
  return response;
}

/** Reads an answer to its end, which the connection may not reach. */
async function whole<T>(reading: Promise<T>, signal: AbortSignal): Promise<T> {
  try {
    return await reading;
  } catch (error) {
    signal.throwIfAborted();
    throw new FontError(error instanceof SyntaxError ? NOT_UNDERSTOOD : UNREACHABLE);
  }
}

/** Runs `read` with a signal that also gives up on a server that does not answer. */
async function patiently<T>(
  signal: AbortSignal,
  read: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const timeout = AbortSignal.timeout(PATIENCE);
  try {
    return await read(AbortSignal.any([signal, timeout]));
  } catch (error) {
    signal.throwIfAborted();
    throw timeout.aborted ? new FontError(UNREACHABLE) : error;
  }
}

/** Every family, by name. Rejects with a `FontError` in words for the user. */
export async function fetchCatalogue(signal: AbortSignal): Promise<CatalogueFont[]> {
  const answer = await patiently(signal, async (both) => {
    const response = await get(CATALOGUE, both);
    if (response === null) throw new FontError(NOT_UNDERSTOOD);
    return whole<unknown>(response.json(), both);
  });
  const fonts = parseCatalogue(answer);
  if (fonts.length === 0) throw new FontError(NOT_UNDERSTOOD);
  return fonts;
}

export function parseCatalogue(answer: unknown): CatalogueFont[] {
  if (!Array.isArray(answer)) return [];
  return answer
    .flatMap((entry: unknown) => catalogueFont(entry) ?? [])
    .sort((a, b) => a.family.localeCompare(b.family));
}

function catalogueFont(entry: unknown): CatalogueFont | null {
  if (typeof entry !== 'object' || entry === null) return null;
  const fields: Record<string, unknown> = { ...entry };
  const { id, family, category, license, weights, styles, subsets } = fields;
  if (typeof id !== 'string' || !/^[a-z0-9-]+$/.test(id)) return null;
  if (typeof family !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N} .&'+-]{0,79}$/u.test(family)) {
    return null;
  }
  if (!isKeyOf(KINDS, category) || !isKeyOf(LICENCES, license)) return null;
  const scripts = strings(subsets).filter((script) => /^[a-z0-9-]+$/.test(script));
  const subset = scripts.includes('latin') ? 'latin' : scripts[0];
  const weight = nearestTo400(Array.isArray(weights) ? weights.filter(isWeight) : []);
  if (subset === undefined || weight === undefined) return null;
  const style = strings(styles).includes('normal') ? 'normal' : 'italic';
  const sample = `${subset}-${String(weight)}-${style}`;
  return { id, family, kind: category, licence: license, sample };
}

function isKeyOf<T extends object>(table: T, key: unknown): key is keyof T {
  return typeof key === 'string' && Object.hasOwn(table, key);
}

function strings(list: unknown): string[] {
  return Array.isArray(list) ? list.filter((each) => typeof each === 'string') : [];
}

function isWeight(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 1000;
}

function nearestTo400(weights: readonly number[]): number | undefined {
  return [...weights].sort((a, b) => Math.abs(a - 400) - Math.abs(b - 400))[0];
}

/** Where the small file is that the chooser draws the family's name with. */
export function sampleUrl({ id, sample }: CatalogueFont): string {
  return `${SAMPLES}/${id}@latest/${sample}.woff2`;
}

export async function fetchSample(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const response = await get(url, signal);
  if (response === null) throw new FontError(NOT_UNDERSTOOD);
  return whole(response.arrayBuffer(), signal);
}

const folderOf = ({ family, licence }: CatalogueFont) =>
  `${REPOSITORY}/${LICENCES[licence].folder}/${family.toLowerCase().replace(/[^a-z0-9]/g, '')}`;

/** The files Google's repository has of the family. */
export async function fetchFamily(
  font: CatalogueFont,
  signal: AbortSignal,
): Promise<readonly GoogleFile[]> {
  const text = await patiently(signal, async (both) => {
    const response = await get(`${folderOf(font)}/METADATA.pb`, both);
    return response === null ? null : whole(response.text(), both);
  });
  const files = text === null ? [] : parseFamily(text);
  if (files.length === 0) {
    throw new FontError(`Google no longer offers “${font.family}” as files. Choose another font.`);
  }
  return files;
}

/** Reads the `fonts` and `axes` of a `METADATA.pb`, a protocol buffer written as text. */
export function parseFamily(text: string): GoogleFile[] {
  const blocks = (name: string) =>
    [...text.matchAll(new RegExp(`^${name} \\{\\r?\\n([\\s\\S]*?)^\\}`, 'gm'))].map(
      ([, body = '']) =>
        new Map(
          [...body.matchAll(/^\s+(\w+): "?(.*?)"?\r?$/gm)].map(([, key = '', value = '']) => [
            key,
            value,
          ]),
        ),
    );
  const axis = blocks('axes').find((each) => each.get('tag') === 'wght');
  const [min, max] = [Number(axis?.get('min_value')), Number(axis?.get('max_value'))];
  return blocks('fonts').flatMap((each) => {
    const fileName = each.get('filename') ?? '';
    const weight = Number(each.get('weight'));
    if (!/^[\w-]+(\[[\w,]+\])?\.ttf$/.test(fileName) || !isWeight(weight)) return [];
    const variable = /\[(.*,)?wght(,.*)?\]/.test(fileName) && isWeight(min) && isWeight(max);
    return [
      {
        fileName,
        weights: variable ? [min, max] : [weight, weight],
        italic: each.get('style') === 'italic',
      },
    ];
  });
}

/** A file of the family, checked to be a font the editor and SimHub can read. */
export async function fetchFontFile(
  font: CatalogueFont,
  { fileName }: GoogleFile,
  signal: AbortSignal,
): Promise<Uint8Array> {
  const response = await get(`${folderOf(font)}/${encodeURIComponent(fileName)}`, signal);
  if (response === null) throw new FontError(`Google no longer offers “${fileName}”.`);
  const bytes = new Uint8Array(await whole(response.arrayBuffer(), signal));
  if (!isTrueType(bytes) || fontInfo(bytes) === null) {
    throw new FontError(`“${fileName}” is not a font the editor can read.`);
  }
  return bytes;
}

/** The licence text that goes with the files; null when there is none beside them. */
export async function fetchLicence(
  font: CatalogueFont,
  signal: AbortSignal,
): Promise<{ kind: LicenceKind; bytes: Uint8Array } | null> {
  const { kind } = LICENCES[font.licence];
  const response = await get(`${folderOf(font)}/${kind}.txt`, signal);
  // The files name their licence themselves.
  if (response === null) return null;
  return { kind, bytes: new Uint8Array(await whole(response.arrayBuffer(), signal)) };
}
