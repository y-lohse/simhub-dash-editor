/** A file with its path relative to what the user picked or dropped, `/`-separated. */
export interface PickedFile {
  path: string;
  file: File;
}

/**
 * The files of a drop, folders walked recursively. Must be called synchronously in the drop
 * handler: the browser empties the DataTransfer once the handler returns.
 */
export function droppedFiles(dataTransfer: DataTransfer): Promise<PickedFile[]> {
  const entries = [...dataTransfer.items].map((item) => item.webkitGetAsEntry());
  const files = [...dataTransfer.files];
  // Drops that carry no file system entries (e.g. built by scripts) still have their files.
  if (entries.length === 0 || entries.some((entry) => entry === null)) {
    return Promise.resolve(files.map((file) => ({ path: file.name, file })));
  }
  return Promise.all(entries.flatMap((entry) => (entry === null ? [] : [walk(entry)]))).then(
    (lists) => lists.flat(),
  );
}

async function walk(entry: FileSystemEntry): Promise<PickedFile[]> {
  if (entry instanceof FileSystemFileEntry) {
    const file = await new Promise<File>((resolve, reject) => {
      entry.file(resolve, reject);
    });
    return [{ path: entry.fullPath, file }];
  }
  if (entry instanceof FileSystemDirectoryEntry) {
    const children = await readAllEntries(entry.createReader());
    return (await Promise.all(children.map(walk))).flat();
  }
  return [];
}

/** `readEntries` returns at most a batch of entries per call; an empty batch means the end. */
async function readAllEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  const all: FileSystemEntry[] = [];
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) return all;
    all.push(...batch);
  }
}
