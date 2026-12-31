/** A file with its path relative to what the user picked or dropped, `/`-separated. */
export interface PickedFile {
  path: string;
  file: File;
}

/**
 * The files of a drop that is to add images, which it takes from whatever else listens: null for a
 * drop without files, and for one with a dashboard file or folder, which opens wherever it lands.
 */
export function droppedImages(event: {
  dataTransfer: DataTransfer;
  preventDefault: () => void;
}): File[] | null {
  const files = [...event.dataTransfer.files];
  const dashboard =
    files.some(({ name }) => /\.(simhubdash|djson)$/i.test(name)) ||
    [...event.dataTransfer.items].some((item) => item.webkitGetAsEntry()?.isDirectory === true);
  if (files.length === 0 || dashboard) return null;
  event.preventDefault();
  return files;
}

/**
 * Reads the files of a drop, folders walked recursively. Must be called synchronously in the drop
 * handler, as the browser empties the DataTransfer once that returns; what it gives can wait.
 */
export function droppedFiles(dataTransfer: DataTransfer): () => Promise<PickedFile[]> {
  const entries = [...dataTransfer.items]
    .filter((item) => item.kind === 'file')
    .map((item) => item.webkitGetAsEntry());
  const files = [...dataTransfer.files];
  return async () => {
    // Drops built by scripts carry files without file system entries.
    if (entries.length === 0 || entries.some((entry) => entry === null)) {
      return files.map((file) => ({ path: file.name, file }));
    }
    const lists = entries.flatMap((entry) => (entry === null ? [] : [walk(entry)]));
    return (await Promise.all(lists)).flat();
  };
}

async function walk(entry: FileSystemEntry): Promise<PickedFile[]> {
  if (isFileEntry(entry)) {
    const file = await new Promise<File>((resolve, reject) => {
      entry.file(resolve, reject);
    });
    return [{ path: entry.fullPath, file }];
  }
  if (isDirectoryEntry(entry)) {
    const children = await readAllEntries(entry.createReader());
    return (await Promise.all(children.map(walk))).flat();
  }
  return [];
}

// Chromium has no global FileSystemFileEntry / FileSystemDirectoryEntry, so `instanceof` cannot
// be used; the entry's own flags are the reliable test.
function isFileEntry(entry: FileSystemEntry): entry is FileSystemFileEntry {
  return entry.isFile;
}

function isDirectoryEntry(entry: FileSystemEntry): entry is FileSystemDirectoryEntry {
  return entry.isDirectory;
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
