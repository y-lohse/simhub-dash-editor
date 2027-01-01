import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { folder } from './folder';

/** Files in memory with the handles of a folder that holds them, and of each of them. */
export class Disk {
  /** What was written and removed through the handles. */
  readonly changes: string[] = [];
  private readonly files = new Map<string, { bytes: Uint8Array; lastModified: number }>();
  private time = 0;

  constructor(files: Readonly<Record<string, string | Uint8Array>>) {
    for (const [name, content] of Object.entries(files)) this.put(name, content);
  }

  /** As another program writes it. */
  put(name: string, content: string | Uint8Array): void {
    const bytes = typeof content === 'string' ? strToU8(content) : content;
    this.files.set(name, { bytes, lastModified: ++this.time });
  }

  delete(name: string): void {
    this.files.delete(name);
  }

  text(name: string): string | undefined {
    const file = this.files.get(name);
    return file && strFromU8(file.bytes);
  }

  bytes(name: string): Uint8Array | undefined {
    return this.files.get(name)?.bytes;
  }

  names(): string[] {
    return [...this.files.keys()].sort();
  }

  folder(): FileSystemDirectoryHandle {
    return {
      ...folder,
      values: () => this.handles(),
      getFileHandle: (name) => Promise.resolve(this.file(name)),
      removeEntry: (name) => {
        this.changes.push(`remove ${name}`);
        this.files.delete(name);
        return Promise.resolve();
      },
    };
  }

  file(name: string): FileSystemFileHandle {
    return {
      kind: 'file',
      name,
      queryPermission: folder.queryPermission,
      requestPermission: folder.requestPermission,
      isSameEntry: folder.isSameEntry,
      getFile: () => {
        const file = this.files.get(name);
        if (file === undefined) return Promise.reject(new DOMException('', 'NotFoundError'));
        const { bytes, lastModified } = file;
        return Promise.resolve(new File([new Uint8Array(bytes)], name, { lastModified }));
      },
      createWritable: () => {
        let written = new Uint8Array();
        const writable: FileSystemWritableFileStream = Object.assign(new WritableStream(), {
          write: (bytes: FileSystemWriteChunkType) => {
            if (!(bytes instanceof Uint8Array)) throw new Error('The editor writes bytes');
            written = new Uint8Array(bytes);
            return Promise.resolve();
          },
          close: () => {
            this.changes.push(`write ${name}`);
            this.put(name, written);
            return Promise.resolve();
          },
          seek: () => Promise.resolve(),
          truncate: () => Promise.resolve(),
        });
        return Promise.resolve(writable);
      },
    };
  }

  private async *handles(): AsyncGenerator<FileSystemFileHandle, undefined> {
    for (const name of await Promise.resolve(this.names())) yield this.file(name);
  }
}

/** The files as SimHub zips them into a `.simhubdash`. */
export function zipped(folderName: string, files: Readonly<Record<string, string>>): Uint8Array {
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([name, text]) => [`${folderName}\\${name}`, strToU8(text)]),
    ),
  );
}

/** The text of each file in a `.simhubdash`, without its folder. */
export function unzipped(bytes: Uint8Array): Record<string, string> {
  return Object.fromEntries(
    Object.entries(unzipSync(bytes)).map(([path, content]) => [
      path.slice(path.indexOf('\\') + 1),
      strFromU8(content),
    ]),
  );
}
