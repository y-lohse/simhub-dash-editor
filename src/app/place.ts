// The user's own folder or .simhubdash file: docs/decisions/0044-saving-to-the-users-files.md.
import { backupsInSimhubdash, isDashboardFile, isOsJunk } from '../model/dashboard-files';
import type { PackageFile } from '../model/dashboard';
import { digest } from './digest';
import { loadFolder, loadSimhubdash, type LoadResult } from './load-dashboard';
import type { WrittenDashboard } from './stored-dashboard';
import { zipInWorker } from './zip-in-worker';

/** A file as it is on disk now. */
export interface DiskFile {
  readonly path: string;
  readonly lastModified: number;
  readonly size: number;
  readonly read: () => Promise<Uint8Array>;
}

/** A file as the editor writes it. */
export interface OutputFile {
  readonly path: string;
  /** The same for the same dashboard, also when the bytes differ, as those of a zip do. */
  readonly content: string;
  readonly bytes: () => Promise<Uint8Array>;
}

/** Where the user keeps the open dashboard. A `.simhubdash` is a place with one file. */
export interface Place {
  readonly name: string;
  readonly handle: FileSystemDirectoryHandle | FileSystemFileHandle;
  /** The files the editor manages; what it leaves alone is not among them. */
  readonly list: () => Promise<DiskFile[]>;
  /** Whether another program's change of the file changes the dashboard. */
  readonly isDashboards: (path: string) => boolean;
  readonly load: (files: readonly PackageFile[]) => LoadResult;
  /** In the order to write them. */
  readonly outputs: (written: WrittenDashboard) => Promise<OutputFile[]>;
  /** Replaces the file in one go; gives its new time. */
  readonly write: (path: string, bytes: Uint8Array) => Promise<number>;
  /** Does nothing when the file is gone already. */
  readonly remove: (path: string) => Promise<void>;
}

export function placeOf(handle: FileSystemDirectoryHandle | FileSystemFileHandle): Place {
  return handle.kind === 'directory' ? folderPlace(handle) : filePlace(handle);
}

function folderPlace(handle: FileSystemDirectoryHandle): Place {
  return {
    name: handle.name,
    handle,
    list: () => filesIn(handle, ''),
    isDashboards: isDashboardFile,
    load: (files) =>
      loadFolder(files.map(({ path, bytes }) => ({ path: `${handle.name}/${path}`, bytes }))),
    outputs: async ({ files, main }) => {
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
    },
    write: async (path, bytes) => {
      const { folder, name } = await folderOf(handle, path);
      return writeFile(await folder.getFileHandle(name, { create: true }), bytes);
    },
    remove: async (path) => {
      const { folder, name } = await folderOf(handle, path);
      await folder.removeEntry(name).catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
      });
    },
  };
}

function filePlace(handle: FileSystemFileHandle): Place {
  return {
    name: handle.name,
    handle,
    list: async () => [diskFile(handle.name, await handle.getFile())],
    isDashboards: () => true,
    load: ([file]) => {
      if (file === undefined) throw new Error('Invariant: a .simhubdash is one file');
      return loadSimhubdash(file.bytes);
    },
    outputs: async ({ folderName, files }) => {
      const parts = await Promise.all(
        files.map(async ({ path, bytes }) => [path, await digest(bytes)]),
      );
      return [
        {
          path: handle.name,
          content: await digest(new TextEncoder().encode(JSON.stringify([folderName, parts]))),
          bytes: async () => {
            // Not part of the dashboard, but lost if the new file did not have them.
            const before = new Uint8Array(await (await handle.getFile()).arrayBuffer());
            return zipInWorker(folderName, [...files, ...backupsInSimhubdash(before)]);
          },
        },
      ];
    },
    write: (_, bytes) => writeFile(handle, bytes),
    remove: () => Promise.reject(new Error('Invariant: the only file is never removed')),
  };
}

async function filesIn(folder: FileSystemDirectoryHandle, parent: string): Promise<DiskFile[]> {
  const found: Promise<DiskFile[]>[] = [];
  for await (const entry of folder.values()) {
    const path = `${parent}${entry.name}`;
    if (isLeftAlone(path, entry.name)) continue;
    found.push(
      entry.kind === 'directory'
        ? filesIn(entry, `${path}/`)
        : entry.getFile().then((file) => [diskFile(path, file)]),
    );
  }
  return (await Promise.all(found)).flat();
}

/** Never read, so never changed or deleted either. */
function isLeftAlone(path: string, name: string): boolean {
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

function diskFile(path: string, file: File): DiskFile {
  const { lastModified, size } = file;
  return {
    path,
    lastModified,
    size,
    read: async () => new Uint8Array(await file.arrayBuffer()),
  };
}

async function folderOf(root: FileSystemDirectoryHandle, path: string) {
  const names = path.split('/');
  const name = names.pop() ?? '';
  let folder = root;
  for (const each of names) folder = await folder.getDirectoryHandle(each, { create: true });
  return { folder, name };
}

async function writeFile(handle: FileSystemFileHandle, bytes: Uint8Array): Promise<number> {
  const writable = await handle.createWritable();
  try {
    await writable.write(new Uint8Array(bytes));
  } catch (error) {
    await writable.abort().catch(() => undefined);
    throw error;
  }
  await writable.close();
  return (await handle.getFile()).lastModified;
}
