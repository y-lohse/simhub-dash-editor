// What the editor knows of the files on disk, and how it tells a change made by another program from
// its own: docs/decisions/0044-saving-to-the-users-files.md.
import { isDashboardFile } from '../model/dashboard-files';
import { isFontLicence } from '../model/edit-fonts';
import { digest } from './digest';
import { withEditorFile } from './editor-file';
import type { DiskFile, OutputFile, Place } from './place';
import type { LoadResult } from './load-dashboard';
import { writtenDashboard, type StoredPlace, type WrittenDashboard } from './stored-dashboard';

/** A file on disk as the editor last read or wrote it. */
export interface KnownFile {
  readonly path: string;
  readonly lastModified: number;
  readonly size: number;
  readonly digest: string;
  /**
   * The `content` of the dashboard's file it holds, '' for one the user chose to overwrite, and null
   * for one that is no part of the open dashboard, which is never deleted.
   */
  readonly content: string | null;
}

/** A change about to be made on disk; `digest` is null for a deletion. */
export interface PlannedChange {
  readonly path: string;
  readonly digest: string | null;
  readonly content: string;
}

/** The place of an open dashboard, with what is known of its files. */
export interface OpenedPlace {
  readonly place: Place;
  readonly known: readonly KnownFile[];
  /** What a save that did not end was writing. */
  readonly planned: readonly PlannedChange[];
  /** The bytes that were opened, for writing them back when a change is undone, by `originalKey`. */
  readonly originals: ReadonlyMap<string, { bytes: Uint8Array; digest: string }>;
}

/** `Place.isDashboards` of a folder: the dashboard's own files, and the licences of its fonts. */
export const isFolderFile = (path: string) => isDashboardFile(path) || isFontLicence(path);

export const originalKey = ({ path, content }: { path: string; content: string }) =>
  `${path}\n${content}`;

export type OpenResult =
  (LoadResult & { ok: true; opened: OpenedPlace }) | { ok: false; error: string };

export async function openPlace(place: Place): Promise<OpenResult> {
  const files = await Promise.all(
    (await place.list()).map(async (file) => ({ ...file, bytes: await file.read() })),
  );
  const loaded = place.load(files.map(({ path, bytes }) => ({ path, bytes })));
  if (!loaded.ok) return loaded;
  const { dashboardPackage, guides, keptData } = loaded;
  const written = writtenDashboard(withEditorFile(dashboardPackage, guides, keptData));
  const outputs = await place.outputs(written);
  const originals = new Map<string, { bytes: Uint8Array; digest: string }>();
  const known = await Promise.all(
    files.map(async ({ path, lastModified, size, bytes }): Promise<KnownFile> => {
      const content = outputs.find((output) => output.path === path)?.content ?? null;
      const hash = await digest(bytes);
      if (content !== null) originals.set(originalKey({ path, content }), { bytes, digest: hash });
      return { path, lastModified, size, digest: hash, content };
    }),
  );
  return { ...loaded, opened: { place, known, planned: [], originals } };
}

/** An empty folder for a new dashboard. */
export function emptyPlace(place: Place): OpenedPlace {
  return { place, known: [], planned: [], originals: new Map() };
}

/**
 * The place of a dashboard restored from the browser's copy. A file that was saved then counts as
 * saved now, also when this version of the editor would write the same dashboard in other bytes.
 */
export async function reopenedPlace(
  place: Place,
  { known, planned }: StoredPlace,
  stored: WrittenDashboard,
  restored: WrittenDashboard,
): Promise<OpenedPlace> {
  const before = await place.outputs(stored);
  const now = await place.outputs(restored);
  const translated = <File extends { path: string; content: string | null }>(file: File): File => {
    const same = before.find(({ path }) => path === file.path)?.content === file.content;
    const content = now.find(({ path }) => path === file.path)?.content;
    return same && content !== undefined ? { ...file, content } : file;
  };
  return {
    place,
    known: known.map(translated),
    planned: planned.map(translated),
    originals: new Map(),
  };
}

export interface Comparison {
  readonly changedOutside: boolean;
  /** The files on disk; those changed outside no longer count as holding the open dashboard. */
  readonly known: readonly KnownFile[];
}

/**
 * Compares the files on disk with what is known of them, reading only those that look changed.
 * Changes of files that are not the dashboard's, such as notes, are left as they are: they do not
 * count, and are not written over.
 */
export async function compareWithDisk(
  disk: readonly DiskFile[],
  known: readonly KnownFile[],
  planned: readonly PlannedChange[],
  isDashboards: Place['isDashboards'],
): Promise<Comparison> {
  const compared = await Promise.all(
    disk.map(async (file) => {
      const { path, lastModified, size } = file;
      const before = known.find((each) => each.path === path);
      if (before?.lastModified === lastModified && before.size === size) {
        return { outside: false, file: before };
      }
      const now = { path, lastModified, size, digest: await digest(await file.read()) };
      if (before?.digest === now.digest) return { outside: false, file: { ...before, ...now } };
      const plan = planned.find((each) => each.path === path);
      if (plan?.digest === now.digest) {
        return { outside: false, file: { ...now, content: plan.content } };
      }
      if (!isDashboards(path) && !(before === undefined && plan !== undefined)) {
        return { outside: false, file: { ...now, content: before?.content ?? null } };
      }
      const managed = before !== undefined && before.content !== null;
      // A new file is there, empty, before its content is.
      const begun = before === undefined && plan !== undefined && size === 0;
      return { outside: !begun, file: { ...now, content: managed || begun ? '' : null } };
    }),
  );
  const deleted = known.filter(
    ({ path }) =>
      !disk.some((file) => file.path === path) &&
      !planned.some((plan) => plan.path === path && plan.digest === null),
  );
  return {
    changedOutside:
      deleted.some(({ path }) => isDashboards(path)) || compared.some(({ outside }) => outside),
    known: [
      ...compared.map(({ file }) => file),
      // Still known, so that they are not written again.
      ...deleted.filter(({ path }) => !isDashboards(path)),
    ],
  };
}

export interface Unsaved {
  readonly writes: readonly OutputFile[];
  readonly removals: readonly string[];
}

/**
 * What is to change on disk for it to hold `outputs`. A file another program made under a name that is
 * not the dashboard's stays.
 */
export function unsavedChanges(
  outputs: readonly OutputFile[],
  known: readonly Pick<KnownFile, 'path' | 'content' | 'digest'>[],
  isDashboards: Place['isDashboards'],
  originals: OpenedPlace['originals'] = new Map(),
): Unsaved {
  return {
    writes: outputs.filter(({ path, content }) => {
      const before = known.find((file) => file.path === path);
      if (!isDashboards(path)) return false;
      // Two loads can give identical model content but different JSON layout or zip bytes.
      const original = originals.get(originalKey({ path, content }));
      return (
        before?.content !== content || (original !== undefined && before.digest !== original.digest)
      );
    }),
    removals: known
      .filter(
        ({ path, content }) =>
          isDashboards(path) && content !== null && !outputs.some((each) => each.path === path),
      )
      .map(({ path }) => path),
  };
}

export async function folderOutputs({ files, main }: WrittenDashboard): Promise<OutputFile[]> {
  // The dashboard last, as it names the others.
  const ordered = [
    ...files.filter(({ path }) => path !== main),
    ...files.filter(({ path }) => path === main),
  ];
  return Promise.all(
    ordered.map(async ({ path, bytes }) => ({
      path,
      content: await digest(bytes),
      bytes: () => Promise.resolve(bytes),
    })),
  );
}

export const sameOnSomeDisks = (a: string, b: string) =>
  a.normalize().toLowerCase() === b.normalize().toLowerCase();

/** A string means remove the old name, before its replacement on case-insensitive disks. */
export function saveOrder<T extends { path: string }>(
  files: readonly T[],
  removals: readonly string[],
): (T | string)[] {
  const left = new Set(removals);
  const steps: (T | string)[] = [];
  for (const file of files) {
    for (const old of left)
      if (sameOnSomeDisks(old, file.path)) {
        steps.push(old);
        left.delete(old);
      }
    steps.push(file);
  }
  return [...steps, ...left];
}
