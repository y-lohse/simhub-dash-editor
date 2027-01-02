import { unzipSync } from 'fflate';

/** A file of a dashboard folder. `path` is relative to the folder and uses `/` separators. */
export interface PackageFile {
  path: string;
  bytes: Uint8Array;
}

/** A `.djson` file and the sidecars SimHub finds next to it by name. */
export interface DjsonFiles {
  /** File name without `.djson`. */
  name: string;
  djson: PackageFile;
  metadata?: PackageFile;
  /** Zip of the dashboard's images. */
  ressources?: PackageFile;
  carclasses?: PackageFile;
  thumbnail?: PackageFile;
  /** Per-screen previews, `<name>.djson.NN.png`, in path order. */
  screenPreviews: PackageFile[];
}

export interface DashboardFiles {
  /** Name of the dashboard folder, if the input had one. */
  folderName?: string;
  main: DjsonFiles;
  widgets: DjsonFiles[];
  fonts: PackageFile[];
  /** Files we don't interpret but keep so they can be written back. */
  otherFiles: PackageFile[];
}

// Older copies that Dash Studio keeps, which are no part of the dashboard.
const BACKUPS = '_Backups/';

export type ReadErrorKind = 'not-a-zip' | 'no-dashboard' | 'ambiguous-main';

export type ReadResult =
  | { ok: true; files: DashboardFiles; warnings: string[] }
  | { ok: false; error: { kind: ReadErrorKind; message: string } };

/** Reads the bytes of a `.simhubdash` file. */
export function readSimhubdash(bytes: Uint8Array): ReadResult {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch {
    return fail(
      'not-a-zip',
      'This file is not a valid .simhubdash package (it is not a zip file).',
    );
  }
  return readDashboardFolder(
    Object.entries(entries)
      .filter(([path]) => !path.endsWith('/') && !path.endsWith('\\'))
      .map(([path, fileBytes]) => ({ path, bytes: fileBytes })),
  );
}

/** The older copies in a `.simhubdash` file, which `readSimhubdash` leaves out; none if it is no zip. */
export function backupsInSimhubdash(bytes: Uint8Array): PackageFile[] {
  const paths: string[] = [];
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, {
      filter: ({ name }) => {
        const path = normalisePath(name);
        if (path.endsWith('/') || isOsJunk(path)) return false;
        paths.push(path);
        return path.includes(BACKUPS);
      },
    });
  } catch {
    return [];
  }
  const folderName = commonTopFolder(paths);
  const start = folderName === undefined ? 0 : folderName.length + 1;
  return Object.entries(entries)
    .map(([name, fileBytes]) => ({ path: normalisePath(name).slice(start), bytes: fileBytes }))
    .filter(({ path }) => path.startsWith(BACKUPS));
}

/** What the editor keeps with a dashboard and SimHub has no place for (docs/format/package.md). */
export const EDITOR_FILE = 'dash-editor.json';

/**
 * Whether the file at `path` in a dashboard folder is the dashboard's own: a `.djson`, a file that
 * goes with one, a font, or the editor's file. Others, such as notes, are only kept.
 */
export function isDashboardFile(path: string): boolean {
  return (
    /^[^/]+\.djson(\.[^/]*)?$/i.test(path) || path.startsWith('_SHFonts/') || path === EDITOR_FILE
  );
}

/**
 * Reads the files of a dashboard folder. Paths may include the folder itself as their first
 * segment (as browser folder pickers report them) and may use `/` or `\` separators.
 */
export function readDashboardFolder(files: PackageFile[]): ReadResult {
  const warnings: string[] = [];
  const seenPaths = new Set<string>();
  const normalised = files
    .map((file) => ({ ...file, path: normalisePath(file.path) }))
    .filter((file) => !isOsJunk(file.path))
    .filter((file) => {
      if (!seenPaths.has(file.path)) {
        seenPaths.add(file.path);
        return true;
      }
      warnings.push(`"${file.path}" appears more than once; only the first copy is used.`);
      return false;
    });
  const folderName = commonTopFolder(normalised.map((file) => file.path));
  const kept = normalised
    .map((file) => ({
      ...file,
      path: folderName === undefined ? file.path : file.path.slice(folderName.length + 1),
    }))
    .filter((file) => !file.path.startsWith(BACKUPS));

  const djsonNames = kept
    .filter((file) => isTopLevel(file.path) && file.path.endsWith('.djson'))
    .map((file) => file.path.slice(0, -'.djson'.length));
  if (djsonNames.length === 0) {
    return fail('no-dashboard', noDashboardMessage(kept, folderName));
  }

  const mainName = findMainName(djsonNames, folderName, kept);
  if (mainName === undefined) {
    return fail(
      'ambiguous-main',
      `Cannot tell which file is the main dashboard among ${djsonNames
        .map((name) => `"${name}.djson"`)
        .join(', ')}. Keep only one, or name it after its folder.`,
    );
  }

  const claimed = new Set<string>();
  const collect = (name: string): DjsonFiles => {
    const take = (path: string): PackageFile | undefined => {
      const file = kept.find((candidate) => candidate.path === path);
      if (file !== undefined) claimed.add(file.path);
      return file;
    };
    const djson = take(`${name}.djson`);
    if (djson === undefined) {
      throw new Error(`Invariant: ${name}.djson was listed but not found`);
    }
    const previewPattern = new RegExp(`^${escapeRegExp(name)}\\.djson\\.\\d+\\.png$`);
    const screenPreviews = kept
      .filter((file) => previewPattern.test(file.path))
      .sort((a, b) => a.path.localeCompare(b.path));
    screenPreviews.forEach((file) => claimed.add(file.path));
    return {
      name,
      djson,
      metadata: take(`${name}.djson.metadata`),
      ressources: take(`${name}.djson.ressources`),
      carclasses: take(`${name}.djson.carclasses`),
      thumbnail: take(`${name}.djson.png`),
      screenPreviews,
    };
  };

  const main = collect(mainName);
  const widgets = djsonNames
    .filter((name) => name !== mainName)
    .sort((a, b) => a.localeCompare(b))
    .map(collect);
  const fonts = kept.filter(
    (file) => /^_SHFonts\/[^/]+$/.test(file.path) && file.path.toLowerCase().endsWith('.ttf'),
  );
  fonts.forEach((file) => claimed.add(file.path));
  const otherFiles = kept.filter((file) => !claimed.has(file.path));

  return {
    ok: true,
    files: {
      ...(folderName === undefined ? {} : { folderName }),
      main,
      widgets,
      fonts,
      otherFiles,
    },
    warnings,
  };
}

function noDashboardMessage(files: PackageFile[], folderName: string | undefined): string {
  const where = folderName === undefined ? 'at the top level' : `directly in "${folderName}"`;
  const nestedFolders = [
    ...new Set(
      files
        .filter((file) => file.path.endsWith('.djson'))
        .map((file) => file.path.slice(0, file.path.lastIndexOf('/'))),
    ),
  ].sort((a, b) => a.localeCompare(b));
  if (nestedFolders.length === 0) {
    return `No dashboard found: there is no .djson file ${where}.`;
  }
  const prefix = folderName === undefined ? '' : `${folderName}/`;
  return `No dashboard found ${where}, but these subfolders contain .djson files: ${nestedFolders
    .map((folder) => `"${prefix}${folder}"`)
    .join(', ')}. Open a single dashboard folder or .simhubdash file.`;
}

function findMainName(
  djsonNames: string[],
  folderName: string | undefined,
  files: PackageFile[],
): string | undefined {
  if (folderName !== undefined && djsonNames.includes(folderName)) return folderName;
  if (djsonNames.length === 1) return djsonNames[0];
  // docs/format/package.md: only the main dashboard has a .metadata.
  const withMetadata = djsonNames.filter((name) =>
    files.some((file) => file.path === `${name}.djson.metadata`),
  );
  return withMetadata.length === 1 ? withMetadata[0] : undefined;
}

function normalisePath(path: string): string {
  return path.replaceAll('\\', '/').replace(/^\/+/, '');
}

function commonTopFolder(paths: string[]): string | undefined {
  const firstSegments = new Set(paths.map((path) => path.split('/')[0]));
  const [only] = firstSegments;
  if (firstSegments.size !== 1 || only === undefined) return undefined;
  return paths.every((path) => path.startsWith(`${only}/`)) ? only : undefined;
}

function isTopLevel(path: string): boolean {
  return !path.includes('/');
}

/** Never read, so never changed or deleted either. */
export function isLeftAlone(path: string, name: string): boolean {
  return (
    name.startsWith('.') ||
    // Chrome's own while it writes the file beside it.
    name.endsWith('.crswap') ||
    path.toLowerCase() === '_backups' ||
    // Import would take it for a folder.
    name.includes('\\') ||
    isOsJunk(path)
  );
}

const osJunkNames = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);

/** Whether the system made the file by itself, such as `.DS_Store`. */
export function isOsJunk(path: string): boolean {
  const segments = path.split('/');
  const fileName = segments[segments.length - 1] ?? '';
  return (
    segments.includes('__MACOSX') ||
    osJunkNames.has(fileName.toLowerCase()) ||
    fileName.startsWith('._')
  );
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function fail(kind: ReadErrorKind, message: string): ReadResult {
  return { ok: false, error: { kind, message } };
}
