import type { PackageFile } from '../model/dashboard';
import type { FontChange } from '../model/edit-fonts';
import type { FontOption } from './font-options';
import {
  fetchFontFile,
  fetchLicence,
  FontError,
  type CatalogueFont,
  type GoogleFile,
} from './google-fonts';

/**
 * The change that leaves the dashboard with the `ticked` options. It fetches every file first and
 * rejects when one fails, so that a font is added whole or not at all.
 */
export async function downloadFonts(
  font: CatalogueFont | null,
  options: readonly FontOption[],
  ticked: ReadonlySet<string>,
  signal: AbortSignal,
  onProgress: (done: number, total: number) => void,
): Promise<FontChange> {
  const remove = options
    .filter(({ key }) => !ticked.has(key))
    .flatMap(({ held }) => held.map(({ path }) => path));
  const wanted = options.flatMap(({ key, held, source, label }) =>
    ticked.has(key) && held.length === 0 && source !== null ? [{ source, label }] : [],
  );
  if (font === null || wanted.length === 0) return { remove, add: [], licence: null };
  const add: PackageFile[] = [];
  for (const { source, label } of wanted) {
    onProgress(add.length, wanted.length);
    try {
      add.push({ path: source.fileName, bytes: await usable(font, source, signal) });
    } catch (error) {
      signal.throwIfAborted();
      const why = error instanceof FontError ? ` ${error.message}` : '';
      throw new FontError(`“${label}” could not be added, so nothing was changed.${why}`);
    }
  }
  const licence = await fetchLicence(font, signal);
  signal.throwIfAborted();
  return { remove, add, licence };
}

async function usable(font: CatalogueFont, source: GoogleFile, signal: AbortSignal) {
  const bytes = await fetchFontFile(font, source, signal);
  try {
    await new FontFace(font.family, new Uint8Array(bytes)).load();
  } catch {
    throw new FontError(`The browser cannot read “${source.fileName}”.`);
  }
  return bytes;
}
