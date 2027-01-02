// Adding, renaming, replacing and deleting the dashboard's pictures and fonts.
import type { Edited, Fields, Refusal } from '../model/change-data';
import type { DashboardPackage } from '../model/dashboard';
import {
  changeFonts,
  deleteFont,
  listFonts,
  type FontChange,
  type LicenceKind,
} from '../model/edit-fonts';
import {
  addImages,
  deleteImage,
  listImages,
  renameImage,
  replaceImage,
  type DashboardImage,
} from '../model/edit-images';
import { readableFont } from '../model/font-info';
import { renameImageLiterals } from '../model/image-refs';
import type { NameRef } from '../model/names-in-files';
import { readPicture } from '../model/read-picture';
import { afterDeleting, FONT_GONE, IMAGE_GONE } from './delete-in-use';

type Resources = ReadonlyMap<string, Uint8Array>;

export function changeResource(
  pkg: DashboardPackage,
  fileName: string,
  data: Fields,
  resources: Resources,
): Edited | Refusal {
  const { op, name } = data;
  switch (op) {
    case 'addFont':
      return addFont(pkg, data, resources);
    case 'deleteFont':
      return removeFont(pkg, data.font);
    case 'addPicture': {
      const read = pictureFrom(data, resources);
      if ('error' in read) return read;
      const { dashboardPackage } = addImages(pkg, fileName, [read.picture]);
      return { dashboardPackage, warnings: read.warning ? [read.warning] : [] };
    }
  }
  const image = findPicture(pkg, data, fileName);
  if ('error' in image) return image;
  if (op === 'deletePicture')
    return {
      dashboardPackage: deleteImage(pkg, image),
      warnings: inUse('Picture', image, IMAGE_GONE),
    };
  if (op === 'replacePicture') {
    const read = pictureFrom({ file: data.file }, resources);
    if ('error' in read) return read;
    const { bytes, image: file } = read.picture;
    return {
      dashboardPackage: replaceImage(pkg, image, bytes, file),
      warnings: read.warning ? [read.warning] : [],
    };
  }
  if (typeof name !== 'string' || !name.trim()) return { error: 'Give a picture and a new name.' };
  const renamed = renameImage(pkg, image, name);
  if (renamed.name === image.name) return { dashboardPackage: renamed.dashboardPackage };
  return renameImageLiterals(
    renamed.dashboardPackage,
    image.name,
    renamed.name,
    image.ambiguous ? image.files : null,
  );
}

function bytesFor(file: unknown, resources: Resources): Uint8Array | Refusal {
  if (typeof file !== 'string' || !file.trim()) return { error: 'Expected a resource file.' };
  return resources.get(file) ?? { error: `Missing resource file "${file}".` };
}

function pictureFrom({ file, name }: Fields, resources: Resources) {
  const bytes = bytesFor(file, resources);
  if ('error' in bytes) return bytes;
  return readPicture(typeof name === 'string' ? name : String(file).replace(/^.*[\\/]/, ''), bytes);
}

function findPicture(
  pkg: DashboardPackage,
  { picture, widget }: Fields,
  fileName: string,
): DashboardImage | Refusal {
  if (typeof picture !== 'string') return { error: 'Give the name of a picture.' };
  const matches = listImages(pkg).filter(
    (image) => image.name === picture && (widget === undefined || image.files.includes(fileName)),
  );
  const [image] = matches;
  if (!image) return { error: `No picture "${picture}".` };
  return matches.length > 1
    ? { error: `Ambiguous picture "${picture}". Choose a widget file.` }
    : image;
}

function inUse(
  kind: string,
  { name, uses }: { readonly name: string; readonly uses: readonly NameRef[] },
  gone: string,
): string[] {
  if (uses.length === 0) return [];
  const places = [...new Set(uses.map(({ place }) => place))].join(', ');
  return [
    `${kind} “${name}” is deleted. It was used here: ${places}. ${afterDeleting(uses, gone)}`,
  ];
}

function addFont(
  pkg: DashboardPackage,
  { file, licence: text }: Fields,
  resources: Resources,
): Edited | Refusal {
  const bytes = bytesFor(file, resources);
  if ('error' in bytes) return bytes;
  if (!readableFont(bytes)) return { error: `"${String(file)}" is not a readable TrueType font.` };
  let licence: FontChange['licence'] = null;
  if (text !== undefined) {
    const kind = licenceKind(text);
    if (kind === null)
      return { error: 'licence: expected a file called OFL.txt, LICENSE.txt or UFL.txt.' };
    const read = bytesFor(text, resources);
    if ('error' in read) return read;
    licence = { kind, bytes: read };
  }
  const add = [{ path: String(file), bytes }];
  return { dashboardPackage: changeFonts(pkg, { remove: [], add, licence }) };
}

/** By the names the repository of Google Fonts gives these files. */
function licenceKind(file: unknown): LicenceKind | null {
  const name = typeof file === 'string' ? file.replace(/^.*[\\/]/, '').toUpperCase() : '';
  if (/(^| )OFL\.TXT$/.test(name)) return 'OFL';
  if (/(^| )LICENSE\.TXT$/.test(name)) return 'LICENSE';
  return /(^| )UFL\.TXT$/.test(name) ? 'UFL' : null;
}

/** All files of a family, or the one file of a weight. */
function removeFont(pkg: DashboardPackage, wanted: unknown): Edited | Refusal {
  if (typeof wanted !== 'string') return { error: 'Give a font family, or a file of one.' };
  const fonts = listFonts(pkg);
  const same = (name: string) => name.toLowerCase() === wanted.toLowerCase();
  const holder = fonts.find(({ files }) => files.some(({ path }) => same(fileOf(path))));
  if (holder !== undefined && holder.files.length > 1) {
    const remove = holder.files.map(({ path }) => path).filter((path) => same(fileOf(path)));
    return { dashboardPackage: changeFonts(pkg, { remove, add: [], licence: null }) };
  }
  const own = fonts.filter(({ family }) => same(family));
  const matches = holder ? [holder] : own.length > 0 ? own : fonts.filter(({ name }) => same(name));
  const [font] = matches;
  const families = (list: typeof fonts) => list.map(({ family }) => family).join(', ') || 'none';
  if (!font) return { error: `No font "${wanted}". Fonts: ${families(fonts)}.` };
  if (matches.length > 1)
    return { error: `Ambiguous font "${wanted}". Use a family: ${families(matches)}.` };
  return {
    dashboardPackage: deleteFont(pkg, font),
    warnings: inUse('Font', { name: font.family, uses: font.uses }, FONT_GONE),
  };
}

const fileOf = (path: string) => path.replace(/^.*\//, '');
