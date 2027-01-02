// The one list of a dashboard's images over the lists of its files, and the changes to it:
// docs/decisions/0025-managing-images.md.
import { md5 } from '@noble/hashes/legacy.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { isLibraryImage } from './button-item';
import { childItems, isContainer, withChildItems } from './containers';
import {
  COPIED_IMAGE,
  type CopiedImage,
  type Dashboard,
  type DashboardFile,
  type DashboardPackage,
  type ImageDescriptor,
  type Item,
  type PackageFile,
} from './dashboard';
import { updateFile } from './edit-dashboard';
import type { ImageFile, ImageSize } from './image-file';
import { fileImageRefs, imageRefs, itemsWithImageName, withImageName } from './image-refs';
import { withImageSize } from './image-size';
import type { NameRef } from './names-in-files';

/** An image as one of the files that hold it names it. */
export interface ImageId {
  readonly fileName: string;
  readonly name: string;
}

/** One entry of the list: the files hold the same bytes under the same name. */
export interface DashboardImage extends ImageId {
  readonly extension: string;
  /** Null when no file has the entry its descriptor names. */
  readonly bytes: Uint8Array | null;
  readonly size: ImageSize | null;
  /** The files that hold it, `fileName` first. */
  readonly files: readonly string[];
  /** Another entry has its name. */
  readonly ambiguous: boolean;
  readonly uses: readonly NameRef[];
}

/** A picture to add, as `readImageFile` read it. */
export interface NewImage {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly image: ImageFile;
}

export function listImages(dashboardPackage: DashboardPackage): DashboardImage[] {
  const entries: {
    name: string;
    extension: string;
    bytes: Uint8Array | null;
    size: ImageSize | null;
    files: string[];
    uses: NameRef[];
  }[] = [];
  const byName = new Map<string, typeof entries>();
  for (const file of filesOf(dashboardPackage)) {
    for (const descriptor of file.dashboard.Images ?? []) {
      const { Name: name, Extension: extension, Width, Height } = descriptor;
      if (name === undefined || extension === undefined || isLibraryImage(name)) continue;
      const bytes = bytesOf(file, descriptor);
      const named = byName.get(name.toLowerCase()) ?? [];
      byName.set(name.toLowerCase(), named);
      const same = named.find((entry) => sameBytes(entry.bytes, bytes));
      if (same !== undefined) {
        same.files.push(file.fileName);
        continue;
      }
      const size =
        Width === undefined || Height === undefined ? null : { width: Width, height: Height };
      const entry = { name, extension, bytes, size, files: [file.fileName], uses: [] };
      named.push(entry);
      entries.push(entry);
    }
  }
  for (const ref of imageRefs(dashboardPackage)) {
    const named = byName.get(ref.name.toLowerCase()) ?? [];
    // A file without the image could mean any of that name.
    const own = named.filter((entry) => entry.files.includes(ref.file));
    for (const entry of own.length > 0 ? own : named) entry.uses.push(ref);
  }
  return entries.map((entry) => ({
    ...entry,
    fileName: entry.files[0] ?? '',
    ambiguous: (byName.get(entry.name.toLowerCase())?.length ?? 0) > 1,
  }));
}

/** The entry `id` is part of. */
export function findImage(
  images: readonly DashboardImage[],
  { fileName, name }: ImageId,
): DashboardImage | undefined {
  return images.find((image) => image.name === name && image.files.includes(fileName));
}

const FORBIDDEN = /[<>:"/\\|?*\p{Cc}]/gu;
const DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

/** A file's name as the name of an image: without its extension and what cannot be in a name. */
export function imageName(fileName: string): string {
  const name = cleanName(fileName.replace(/\.(png|jpe?g|svg)$/i, ''), 'image');
  // "None" is what SimHub writes for no image (docs/format/simhub-item-model.md).
  return name.toLowerCase() === 'none' ? `${name} image` : name;
}

/** `text` without what Windows cannot have in a file name; `kind` when nothing is left. */
export function cleanName(text: string, kind: string): string {
  const name = text
    .replace(FORBIDDEN, '')
    .replace(/^(\s|\._)+/, '')
    .slice(0, 80)
    .replace(/[\s.]+$/, '');
  if (name === '') return kind;
  return DEVICE.test(name) ? `${name} ${kind}` : name;
}

/** `name`, or else its first free number from 2, whatever the case. */
function freeImageName(name: string, taken: ReadonlySet<string>): string {
  let free = name;
  for (let number = 2; taken.has(free.toLowerCase()); number++) {
    free = `${name} ${String(number)}`;
  }
  return free;
}

/** Every name in use, lowercased, but those of `except`. */
function takenNames(dashboardPackage: DashboardPackage, except?: DashboardImage): Set<string> {
  const taken = new Set<string>();
  for (const file of filesOf(dashboardPackage)) {
    const own = except?.files.includes(file.fileName) === true ? except : undefined;
    for (const { Name } of file.dashboard.Images ?? []) {
      if (Name !== undefined && Name !== own?.name) taken.add(Name.toLowerCase());
    }
    for (const { path } of file.images ?? []) {
      if (own !== undefined && path === `${own.name}${own.extension}`) continue;
      taken.add(path.replace(/\.[^.]*$/, '').toLowerCase());
    }
  }
  return taken;
}

function describe(name: string, bytes: Uint8Array, { extension, size }: ImageFile) {
  return {
    Name: name,
    Extension: extension,
    Modified: false,
    Optimized: true,
    Width: size.width,
    Height: size.height,
    Length: bytes.length,
    MD5: bytesToHex(md5(bytes)),
  };
}

/** The package with the pictures in the file `fileName`, and the names they got. */
export function addImages(
  dashboardPackage: DashboardPackage,
  fileName: string,
  images: readonly NewImage[],
): { dashboardPackage: DashboardPackage; names: string[] } {
  const names: string[] = [];
  let next = dashboardPackage;
  for (const { name, bytes, image } of images) {
    const free = freeImageName(imageName(name), takenNames(next));
    names.push(free);
    next = updateFile(next, fileName, (file) =>
      withEntry(file, describe(free, bytes, image), bytes),
    );
  }
  return { dashboardPackage: next, names };
}

function withEntry(file: DashboardFile, descriptor: ImageDescriptor, bytes: Uint8Array) {
  return {
    ...file,
    dashboard: { ...file.dashboard, Images: [...(file.dashboard.Images ?? []), descriptor] },
    images: [
      ...(file.images ?? []),
      { path: `${descriptor.Name ?? ''}${descriptor.Extension ?? ''}`, bytes },
    ],
  };
}

/**
 * The package in which the file `fileName` holds the image `id`, and the name it has there: its
 * own, or a numbered one where the file has another image of that name.
 */
export function imageInFile(
  dashboardPackage: DashboardPackage,
  fileName: string,
  id: ImageId,
): { dashboardPackage: DashboardPackage; name: string } {
  const source = fileNamed(dashboardPackage, id.fileName);
  const target = fileNamed(dashboardPackage, fileName);
  const descriptor = source?.dashboard.Images?.find(({ Name }) => Name === id.name);
  const bytes = source === undefined ? null : bytesOf(source, descriptor);
  if (target === undefined || descriptor === undefined || bytes === null || source === target) {
    return { dashboardPackage, name: id.name };
  }
  const lower = id.name.toLowerCase();
  const held = target.dashboard.Images?.find((own) => {
    const name = own.Name?.toLowerCase();
    return (
      (name === lower || name?.replace(/ \d+$/, '') === lower) &&
      sameBytes(bytesOf(target, own), bytes)
    );
  })?.Name;
  if (held !== undefined) return { dashboardPackage, name: held };
  const taken = takenNames(dashboardPackage);
  const holds =
    target.dashboard.Images?.some(({ Name }) => Name?.toLowerCase() === lower) === true ||
    target.images?.some(({ path }) => path.replace(/\.[^.]*$/, '').toLowerCase() === lower);
  const name = holds === true ? freeImageName(id.name, taken) : id.name;
  const copy = {
    ...descriptor,
    Name: name,
    [COPIED_IMAGE]: {
      addedList: target.dashboard.Images === undefined,
      addedZip: target.images === null,
    },
  };
  return {
    dashboardPackage: updateFile(dashboardPackage, fileName, (file) =>
      withEntry(file, copy, bytes),
    ),
    name,
  };
}

/**
 * `items` of the file `from` as the file `to` can show them: it gets the images they name, and
 * their settings the names those have there.
 */
export function itemsForFile(
  dashboardPackage: DashboardPackage,
  from: string,
  to: string,
  items: readonly Item[],
): { dashboardPackage: DashboardPackage; items: Item[] } {
  const source = fileNamed(dashboardPackage, from);
  let next = dashboardPackage;
  let moved = [...items];
  if (source === undefined || from === to) return { dashboardPackage, items: moved };
  const shown: DashboardFile = {
    ...source,
    dashboard: { Screens: [{ Items: moved }] },
  };
  const names = new Set(
    fileImageRefs(shown, filesOf(dashboardPackage))
      .filter((ref) => ref.file === from)
      .map((ref) => ref.name),
  );
  for (const name of names) {
    if (source.dashboard.Images?.some(({ Name }) => Name === name) !== true) continue;
    const carried = imageInFile(next, to, { fileName: from, name });
    next = carried.dashboardPackage;
    if (carried.name !== name) moved = itemsWithImageName(moved, name, carried.name);
  }
  return { dashboardPackage: next, items: moved };
}

/**
 * `after` with a copy of each image an edit newly named in a file that lacks it: picked in a list,
 * or typed in a formula.
 */
export function withNeededImages(
  before: DashboardPackage,
  after: DashboardPackage,
): DashboardPackage {
  if (before === after || !filesOf(after).some((file) => file.dashboard.Images?.length)) {
    return after;
  }
  const old = filesOf(before);
  const files = filesOf(after);
  let next = after;
  for (const file of files) {
    const earlier = old.find((candidate) => candidate.fileName === file.fileName);
    if (earlier === undefined || earlier.dashboard === file.dashboard) continue;
    const had = new Set(fileImageRefs(earlier, old).map((ref) => `${ref.file}\0${ref.name}`));
    for (const ref of fileImageRefs(file, files)) {
      if (had.has(`${ref.file}\0${ref.name}`)) continue;
      const holds = (candidate: DashboardFile | undefined) =>
        candidate?.dashboard.Images?.some(
          ({ Name }) => Name?.toLowerCase() === ref.name.toLowerCase(),
        ) === true;
      if (holds(fileNamed(next, ref.file))) continue;
      const donor = filesOf(next).find(holds);
      const name = donor?.dashboard.Images?.find(
        ({ Name }) => Name?.toLowerCase() === ref.name.toLowerCase(),
      )?.Name;
      if (donor === undefined || name === undefined) continue;
      next = imageInFile(next, ref.file, {
        fileName: donor.fileName,
        name,
      }).dashboardPackage;
    }
  }
  return next;
}

/**
 * The files a change of `image` reaches: those that hold it, and, when no other image has its name,
 * those that name it without holding it.
 */
function scopeOf(dashboardPackage: DashboardPackage, image: DashboardImage): string[] {
  return filesOf(dashboardPackage)
    .map((file) => file.fileName)
    .filter(
      (fileName) =>
        image.files.includes(fileName) ||
        (!image.ambiguous && image.uses.some((use) => use.file === fileName)),
    );
}

function updateDashboards(
  dashboardPackage: DashboardPackage,
  image: DashboardImage,
  to: string | null,
): DashboardPackage {
  const scope = scopeOf(dashboardPackage, image);
  // A value passed to a widget is written in another file than the one it is looked up in.
  const written = image.ambiguous ? scope : filesOf(dashboardPackage).map((file) => file.fileName);
  return written.reduce(
    (current, fileName) =>
      updateFile(current, fileName, (file) => {
        const dashboard = withImageName(file.dashboard, image.name, to);
        return dashboard === file.dashboard ? file : { ...file, dashboard };
      }),
    dashboardPackage,
  );
}

/** Changes the entries of `image` in the files that hold it; null takes them out. */
function updateEntries(
  dashboardPackage: DashboardPackage,
  image: DashboardImage,
  update: (
    descriptor: ImageDescriptor,
    entry: PackageFile | undefined,
  ) => { descriptor: ImageDescriptor; entry: PackageFile | undefined } | null,
): DashboardPackage {
  return image.files.reduce(
    (current, fileName) =>
      updateFile(current, fileName, (file) => {
        const Images = file.dashboard.Images ?? [];
        const index = Images.findIndex(({ Name }) => Name === image.name);
        const descriptor = Images[index];
        if (descriptor === undefined) return file;
        const path = `${image.name}${descriptor.Extension ?? ''}`;
        const entry = file.images?.find((candidate) => candidate.path === path);
        const next = update(descriptor, entry);
        const images =
          file.images === null || entry === undefined
            ? file.images
            : file.images.flatMap((candidate) =>
                candidate !== entry ? [candidate] : next?.entry === undefined ? [] : [next.entry],
              );
        return {
          ...file,
          dashboard: {
            ...file.dashboard,
            Images:
              next === null ? Images.toSpliced(index, 1) : Images.with(index, next.descriptor),
          },
          images,
        };
      }),
    dashboardPackage,
  );
}

/**
 * The package with the image called `wanted`, or that with a number when another image has it, and
 * the places where a formula writes the old name.
 */
export function renameImage(
  dashboardPackage: DashboardPackage,
  id: ImageId,
  wanted: string,
): { dashboardPackage: DashboardPackage; name: string; formulas: string[] } {
  const image = findImage(listImages(dashboardPackage), id);
  const cleaned = imageName(wanted);
  if (image === undefined || wanted.trim() === '' || cleaned === image.name) {
    return { dashboardPackage, name: id.name, formulas: [] };
  }
  const name = freeImageName(cleaned, takenNames(dashboardPackage, image));
  const renamed = updateEntries(dashboardPackage, image, (descriptor, entry) => ({
    descriptor: { ...descriptor, Name: name },
    entry: entry && { ...entry, path: `${name}${descriptor.Extension ?? ''}` },
  }));
  return {
    dashboardPackage: updateDashboards(renamed, image, name),
    name,
    formulas: [...new Set(image.uses.filter((use) => use.formula).map((use) => use.place))],
  };
}

/** The package with other bytes under the image's name, and automatic sizes that follow them. */
export function replaceImage(
  dashboardPackage: DashboardPackage,
  id: ImageId,
  bytes: Uint8Array,
  file: ImageFile,
): DashboardPackage {
  const image = findImage(listImages(dashboardPackage), id);
  if (image === undefined || sameBytes(image.bytes, bytes)) return dashboardPackage;
  const { Name, ...described } = describe(image.name, bytes, file);
  const replaced = updateEntries(dashboardPackage, image, (descriptor) => ({
    // What SimHub may have said of the file stays, such as `Optimized`.
    descriptor: {
      ...descriptor,
      Extension: described.Extension,
      Width: described.Width,
      Height: described.Height,
      Length: described.Length,
      MD5: described.MD5,
    },
    entry: { path: `${Name}${described.Extension}`, bytes },
  }));
  if (image.size?.width === file.size.width && image.size.height === file.size.height) {
    return replaced;
  }
  return image.files.reduce(
    (current, fileName) => updateFile(current, fileName, (each) => resized(each, image.name)),
    replaced,
  );
}

function resized(file: DashboardFile, name: string): DashboardFile {
  const images = file.dashboard.Images ?? [];
  const items = (list: Item[]): Item[] => {
    const next = list.map((item) => {
      const sized =
        (item.kind === 'ImageItem' || item.kind === 'ButtonItem') && item.props.Image === name
          ? withImageSize(item, images)
          : item;
      if (!isContainer(sized)) return sized;
      const children = childItems(sized);
      const resizedChildren = items(children);
      return resizedChildren === children ? sized : withChildItems(sized, resizedChildren);
    });
    return next.every((item, i) => item === list[i]) ? list : next;
  };
  const Screens = file.dashboard.Screens?.map((screen) => {
    if (screen.Items === undefined) return screen;
    const Items = items(screen.Items);
    return Items === screen.Items ? screen : { ...screen, Items };
  });
  return Screens === undefined ? file : { ...file, dashboard: { ...file.dashboard, Screens } };
}

/** The package without the image; settings that named it name none. */
export function deleteImage(dashboardPackage: DashboardPackage, id: ImageId): DashboardPackage {
  const image = findImage(listImages(dashboardPackage), id);
  if (image === undefined) return dashboardPackage;
  return updateDashboards(
    updateEntries(dashboardPackage, image, () => null),
    image,
    null,
  );
}

/** The package as it is exported: without the copies the editor made that nothing names. */
export function withoutUnusedCopies(dashboardPackage: DashboardPackage): DashboardPackage {
  if (imageCopies(dashboardPackage).length === 0) return dashboardPackage;
  const used = new Set(imageRefs(dashboardPackage).map((ref) => `${ref.file}\0${ref.name}`));
  return filesOf(dashboardPackage).reduce(
    (current, { fileName }) =>
      updateFile(current, fileName, (file) => {
        const unused = (file.dashboard.Images ?? []).filter(
          (descriptor) =>
            descriptor[COPIED_IMAGE] !== undefined &&
            !used.has(`${fileName}\0${descriptor.Name ?? ''}`),
        );
        if (unused.length === 0) return file;
        const paths = new Set(unused.map((each) => `${each.Name ?? ''}${each.Extension ?? ''}`));
        const Images = (file.dashboard.Images ?? []).filter((each) => !unused.includes(each));
        const images = (file.images ?? []).filter((each) => !paths.has(each.path));
        const made = (file.dashboard.Images ?? []).flatMap((each) => each[COPIED_IMAGE] ?? []);
        const dashboard: Dashboard = { ...file.dashboard, Images };
        if (Images.length === 0 && made.some((copy) => copy.addedList)) delete dashboard.Images;
        return {
          ...file,
          dashboard,
          images: images.length === 0 && made.some((copy) => copy.addedZip) ? null : images,
        };
      }),
    dashboardPackage,
  );
}

/** A copy the editor made, for saving beside the files, which cannot say it. */
export interface ImageCopy extends ImageId, CopiedImage {}

export function imageCopies(dashboardPackage: DashboardPackage): ImageCopy[] {
  return filesOf(dashboardPackage).flatMap(({ fileName, dashboard }) =>
    (dashboard.Images ?? []).flatMap((descriptor) => {
      const copy = descriptor[COPIED_IMAGE];
      return copy === undefined ? [] : [{ fileName, name: descriptor.Name ?? '', ...copy }];
    }),
  );
}

export function withImageCopies(
  dashboardPackage: DashboardPackage,
  copies: readonly ImageCopy[],
): DashboardPackage {
  return copies.reduce(
    (current, { fileName, name, addedList, addedZip }) =>
      updateFile(current, fileName, (file) => {
        const Images = file.dashboard.Images?.map((descriptor) =>
          descriptor.Name === name
            ? { ...descriptor, [COPIED_IMAGE]: { addedList, addedZip } }
            : descriptor,
        );
        return Images === undefined ? file : { ...file, dashboard: { ...file.dashboard, Images } };
      }),
    dashboardPackage,
  );
}

function filesOf({ main, widgets }: DashboardPackage): DashboardFile[] {
  return [main, ...widgets];
}

function fileNamed(
  dashboardPackage: DashboardPackage,
  fileName: string,
): DashboardFile | undefined {
  return filesOf(dashboardPackage).find((file) => file.fileName === fileName);
}

export function bytesOf(
  file: DashboardFile,
  descriptor: ImageDescriptor | undefined,
): Uint8Array | null {
  const path = `${descriptor?.Name ?? ''}${descriptor?.Extension ?? ''}`;
  return file.images?.find((entry) => entry.path === path)?.bytes ?? null;
}

function sameBytes(a: Uint8Array | null, b: Uint8Array | null): boolean {
  if (a === b) return true;
  return a !== null && b !== null && a.length === b.length && a.every((byte, i) => byte === b[i]);
}
