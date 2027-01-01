// The saved form and its version: docs/decisions/0044-saving-to-the-users-files.md.
import type { DashboardPackage } from '../model/dashboard';
import { readDashboardFolder, type PackageFile } from '../model/dashboard-files';
import {
  imageCopies,
  withImageCopies,
  withoutUnusedCopies,
  type ImageCopy,
} from '../model/edit-images';
import { writeDashboardFolder, zipImages } from '../model/export-package';
import { parseDashboardFiles } from '../model/parse-package';
import { takeEditorFile, withEditorFile, type LoadedDashboard } from './editor-file';
import { fromStoredGuides, toStoredGuides, type Guides, type StoredGuides } from './guides';
import type { KnownFile, PlannedChange } from './known-files';
import type { TestState } from './test-state';

const VERSION = 1;

export interface StoredDashboard {
  readonly version: typeof VERSION;
  readonly folderName: string;
  /** As export writes them, relative to the dashboard folder. */
  readonly files: readonly PackageFile[];
  readonly unexported: boolean;
  readonly testState: TestState;
  /** Missing from records saved before the editor copied images. */
  readonly imageCopies?: readonly ImageCopy[];
  /**
   * The guides that are not in `files`: all of them in records saved before the editor had a file of
   * its own, later only those of a dashboard whose file cannot be read. Missing from records saved
   * before there were guides.
   */
  readonly guides?: readonly StoredGuides[];
  /**
   * Whether the preview pictures show an earlier version. Missing from records saved before export
   * drew them.
   */
  readonly oldPictures?: boolean;
  /** Missing for a dashboard that is kept in the browser only. */
  readonly place?: StoredPlace;
}

/** The user's folder or file, and what was last known of what is in it. */
export interface StoredPlace {
  readonly handle: FileSystemDirectoryHandle | FileSystemFileHandle;
  readonly known: readonly KnownFile[];
  readonly planned: readonly PlannedChange[];
}

/** A dashboard as files, relative to its folder. */
export interface WrittenDashboard {
  readonly folderName: string;
  /** The path of the dashboard's own file. */
  readonly main: string;
  readonly files: readonly PackageFile[];
}

export type RestoreResult =
  | (LoadedDashboard & {
      ok: true;
      /** What the record's files hold, which may lack some of `guides`. */
      saved: DashboardPackage;
      unexported: boolean;
      oldPictures: boolean;
      testState: TestState;
    })
  | { ok: false; error: string };

// What the last save wrote, and only that: kept for each version of the undo history, it would hold
// a zip of the pictures for every change of them. Packages are never changed in place, so a change
// of test values alone writes no dashboard, and an edit that leaves a file's images zips nothing.
let latest: {
  readonly dashboardPackage: DashboardPackage;
  readonly files: readonly PackageFile[];
  readonly zips: ReadonlyMap<readonly PackageFile[], Uint8Array>;
} | null = null;

function filesOf(dashboardPackage: DashboardPackage): readonly PackageFile[] {
  if (latest?.dashboardPackage === dashboardPackage) return latest.files;
  const zips = new Map<readonly PackageFile[], Uint8Array>();
  const files = writeDashboardFolder(dashboardPackage, (images) => {
    const bytes = latest?.zips.get(images) ?? zipImages(images);
    zips.set(images, bytes);
    return bytes;
  }).map(({ path, bytes }) => ({ path, bytes: wholeBuffer(bytes) }));
  latest = { dashboardPackage, files, zips };
  return files;
}

const trimmed = new WeakMap<Uint8Array, Uint8Array>();

// IndexedDB copies the whole buffer behind a view, which may be all of the opened zip. Copied once
// for all the versions that share the bytes.
function wholeBuffer(bytes: Uint8Array): Uint8Array {
  if (bytes.byteLength === bytes.buffer.byteLength) return bytes;
  const known = trimmed.get(bytes);
  if (known !== undefined) return known;
  const copy = bytes.slice();
  trimmed.set(bytes, copy);
  return copy;
}

/** The files as they are saved for the user, which leaves out what export does. */
export function writtenDashboard(dashboardPackage: DashboardPackage): WrittenDashboard {
  return {
    folderName: dashboardPackage.folderName,
    main: dashboardPackage.main.fileName,
    files: filesOf(withoutUnusedCopies(dashboardPackage)),
  };
}

/** `outsideFiles` are the guides that `dashboardPackage` has no file for. */
export function toStored(
  dashboardPackage: DashboardPackage,
  unexported: boolean,
  oldPictures: boolean,
  testState: TestState,
  outsideFiles: Guides,
): StoredDashboard {
  return {
    version: VERSION,
    folderName: dashboardPackage.folderName,
    files: filesOf(dashboardPackage),
    unexported,
    testState,
    imageCopies: imageCopies(dashboardPackage),
    guides: toStoredGuides(dashboardPackage, outsideFiles),
    oldPictures,
  };
}

/** Reads what `toStored` made, through import. */
export function fromStored(record: unknown): RestoreResult {
  if (isObject(record) && 'version' in record && record.version !== VERSION) {
    return fail('It was saved by a different version of the editor.');
  }
  if (!isStored(record)) return fail('The saved data is damaged.');
  const read = readDashboardFolder(
    record.files.map(({ path, bytes }) => ({ path: `${record.folderName}/${path}`, bytes })),
  );
  if (!read.ok) return fail(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) return fail(parsed.error.message);
  const { setValues, field, setHardware } = record.testState;
  const loaded = takeEditorFile(
    withImageCopies(parsed.dashboardPackage, record.imageCopies ?? []),
    [...read.warnings, ...parsed.warnings],
  );
  const { dashboardPackage, guides, keptData } = loaded;
  const outsideFiles = fromStoredGuides(dashboardPackage, record.guides ?? []);
  const isToSave = keptData !== null && Object.keys(outsideFiles).length > 0;
  return {
    ok: true,
    ...loaded,
    guides: { ...outsideFiles, ...guides },
    saved: withEditorFile(dashboardPackage, guides, keptData),
    unexported: record.unexported || isToSave,
    oldPictures: record.oldPictures ?? record.unexported,
    testState: { setValues, field, setHardware },
  };
}

/** The place in what `toStored` made, and the files saved with it. */
export function placeIn(
  record: unknown,
): { place: StoredPlace; folderName: string; files: readonly PackageFile[] } | null {
  if (!isStored(record) || record.place === undefined) return null;
  return { place: record.place, folderName: record.folderName, files: record.files };
}

function fail(error: string): RestoreResult {
  return { ok: false, error };
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

function isStored(value: unknown): value is StoredDashboard {
  return (
    isObject(value) &&
    'version' in value &&
    value.version === VERSION &&
    'folderName' in value &&
    typeof value.folderName === 'string' &&
    'files' in value &&
    Array.isArray(value.files) &&
    value.files.every(isFile) &&
    'unexported' in value &&
    typeof value.unexported === 'boolean' &&
    'testState' in value &&
    isTestState(value.testState)
  );
}

function isFile(value: unknown): value is PackageFile {
  return (
    isObject(value) &&
    'path' in value &&
    typeof value.path === 'string' &&
    'bytes' in value &&
    value.bytes instanceof Uint8Array
  );
}

// What is inside the maps and the cars is covered by the version.
function isTestState(value: unknown): value is TestState {
  return (
    isObject(value) &&
    'setValues' in value &&
    value.setValues instanceof Map &&
    'setHardware' in value &&
    value.setHardware instanceof Map &&
    'field' in value &&
    Array.isArray(value.field)
  );
}
