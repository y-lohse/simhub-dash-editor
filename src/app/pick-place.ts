// Chrome's dialogs for opening files to read and write, and what is dropped on the page.
import { isOsJunk } from '../model/dashboard-files';
import { dashboardNameProblem } from '../model/new-dashboard';
import { isSimhubdash } from './load-dashboard';
import { placeOf, type Place } from './place';

/** Whether the browser lets a page save to the user's files. */
export function savesToFiles(): boolean {
  return window.showDirectoryPicker !== undefined;
}

// Chrome opens its dialogs where the one with the same id was last.
const DIALOG = 'dashboards';

/** Null when the user cancels. Chrome also reports a refused folder or permission that way. */
export async function pickFolder(): Promise<Place | null> {
  const handle = await unlessCancelled(
    window.showDirectoryPicker?.({ id: DIALOG, mode: 'readwrite' }),
  );
  return handle === undefined ? null : placeOf(handle);
}

/** Null when the user cancels; a file they do not allow to be written is opened all the same. */
export async function pickFile(): Promise<Place | null> {
  const handles = await unlessCancelled(
    window.showOpenFilePicker?.({
      id: DIALOG,
      types: [{ description: 'SimHub dashboard', accept: { 'application/zip': ['.simhubdash'] } }],
    }),
  );
  const handle = handles?.[0];
  if (handle === undefined) return null;
  await askToWrite(handle);
  return placeOf(handle);
}

/**
 * The one folder or `.simhubdash` that was dropped; null for anything else, which can only be read.
 * Must be called within the drop event.
 */
export async function droppedPlace(dataTransfer: DataTransfer): Promise<Place | null> {
  const dropped = [...dataTransfer.items].filter((item) => item.kind === 'file');
  const [item] = dropped;
  if (!savesToFiles() || dropped.length !== 1 || item?.getAsFileSystemHandle === undefined) {
    return null;
  }
  // Chrome refuses some folders, which can still be read as before.
  const handle = (await item.getAsFileSystemHandle().catch(() => null)) ?? null;
  if (handle === null || (handle.kind === 'file' && !isSimhubdash(handle.name))) return null;
  await askToWrite(handle);
  return placeOf(handle);
}

/** Why a new dashboard cannot be made in the folder; null when it can. */
export async function newFolderProblem(place: Place): Promise<string | null> {
  const { handle, name } = place;
  const problem = dashboardNameProblem(name);
  if (problem !== null) {
    return `The dashboard would be named after its folder, “${name}”. ${problem}`;
  }
  if (handle.kind === 'directory') {
    for await (const entry of handle.keys()) {
      if (!isOsJunk(entry)) {
        return `The folder “${name}” is not empty. Make a new folder for the dashboard, or pick an empty one.`;
      }
    }
  }
  return null;
}

async function askToWrite(handle: FileSystemHandle): Promise<void> {
  // Whatever comes of it, saving looks at the permission itself.
  await handle.requestPermission({ mode: 'readwrite' }).catch(() => undefined);
}

async function unlessCancelled<Picked>(
  picking: Promise<Picked> | undefined,
): Promise<Picked | undefined> {
  try {
    return await picking;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return undefined;
    throw error;
  }
}
