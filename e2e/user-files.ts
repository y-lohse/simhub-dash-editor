// The user's own files for the specs that save to them. Playwright cannot use Chrome's dialogs, so
// the pickers give handles of the page's private file system, which have the same methods. The code
// for the page is in strings, as e2e/ compiles without the DOM types.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, type Page } from '@playwright/test';

/** Text by path, one character for each byte. */
export type Files = Record<string, string>;

/**
 * Replaces the pickers and the permission. `window.changes` lists what the page changes on disk since it
 * was loaded.
 */
export async function useUserFiles(page: Page) {
  await page.addInitScript(`
    window.changes = [];
    window.failWith = null;
    window.failures = 0;
    const pick = async (kind) => {
      const name = window.nextPick;
      if (name === undefined) throw new DOMException('cancelled', 'AbortError');
      delete window.nextPick;
      const root = await navigator.storage.getDirectory();
      return kind === 'file' ? root.getFileHandle(name) : root.getDirectoryHandle(name);
    };
    window.showDirectoryPicker = () => pick('folder');
    window.showOpenFilePicker = async () => [await pick('file')];

    // Kept in the session, as the permission outlives the page.
    FileSystemHandle.prototype.queryPermission = async () =>
      sessionStorage.getItem('permission') ?? 'granted';
    FileSystemHandle.prototype.requestPermission = async () => {
      const answer = sessionStorage.getItem('answer') ?? 'granted';
      sessionStorage.setItem('permission', answer);
      return answer;
    };

    const { createWritable } = FileSystemFileHandle.prototype;
    FileSystemFileHandle.prototype.createWritable = async function (...args) {
      if (window.failWith !== null) {
        window.failures++;
        throw new DOMException('no', window.failWith);
      }
      if (window.beforeWrite) await window.beforeWrite(this.name);
      window.changes.push('write ' + this.name);
      return createWritable.apply(this, args);
    };
    window.writeOutside = createWritable;
    const { removeEntry } = FileSystemDirectoryHandle.prototype;
    FileSystemDirectoryHandle.prototype.removeEntry = async function (name, options) {
      window.changes.push('remove ' + name);
      return removeEntry.call(this, name, options);
    };
    window.removeOutside = removeEntry;
  `);
}

/** Makes the browser one that cannot save to the user's files, as Firefox and Safari. */
export const withoutUserFiles = (page: Page) =>
  page.addInitScript(`
    delete window.showDirectoryPicker;
    delete window.showOpenFilePicker;
    delete DataTransferItem.prototype.getAsFileSystemHandle;
  `);

/** Writes files below \`folder\` as another program would; '' is where the picked files are. */
export async function putFiles(page: Page, folder: string, files: Files) {
  await page.evaluate(`(async (folder, files) => {
    for (const [path, text] of Object.entries(files)) {
      let parent = await navigator.storage.getDirectory();
      const names = [...folder.split('/').filter(Boolean), ...path.split('/')];
      const name = names.pop();
      for (const each of names) parent = await parent.getDirectoryHandle(each, { create: true });
      const handle = await parent.getFileHandle(name, { create: true });
      const writable = await window.writeOutside.call(handle);
      await writable.write(Uint8Array.from(text, (character) => character.charCodeAt(0)));
      await writable.close();
    }
  })(${JSON.stringify(folder)}, ${JSON.stringify(files)})`);
}

export async function removeFile(page: Page, folder: string, name: string) {
  await page.evaluate(`(async () => {
    const root = await navigator.storage.getDirectory();
    const folder = ${JSON.stringify(folder)};
    const parent = folder === '' ? root : await root.getDirectoryHandle(folder);
    await window.removeOutside.call(parent, ${JSON.stringify(name)}, { recursive: true });
  })()`);
}

/** Every file below \`folder\`, by path. */
export function filesIn(page: Page, folder: string): Promise<Files> {
  return page.evaluate<Files>(`(async () => {
    const files = {};
    const walk = async (parent, path) => {
      for await (const [name, handle] of parent.entries()) {
        // Chrome's own, there only while it writes.
        if (name.endsWith('.crswap')) continue;
        if (handle.kind === 'directory') await walk(handle, path + name + '/');
        else {
          const bytes = new Uint8Array(await (await handle.getFile()).arrayBuffer());
          files[path + name] = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
        }
      }
    };
    const root = await navigator.storage.getDirectory();
    const folder = ${JSON.stringify(folder)};
    await walk(folder === '' ? root : await root.getDirectoryHandle(folder, { create: true }), '');
    return files;
  })()`);
}

export async function fileText(page: Page, folder: string, path: string): Promise<string> {
  return (await filesIn(page, folder))[path] ?? '';
}

/** The files of a folder of the repository. */
export function repositoryFiles(folder: string): Files {
  return Object.fromEntries(
    readdirSync(folder, { recursive: true, encoding: 'utf8' })
      .map((name) => join(folder, name))
      .filter((path) => statSync(path).isFile())
      .map((path) => [relative(folder, path), readFileSync(path, 'latin1')]),
  );
}

export async function emptyFolder(page: Page, name: string) {
  await page.evaluate(`navigator.storage.getDirectory().then((root) =>
    root.getDirectoryHandle(${JSON.stringify(name)}, { create: true }).then(() => undefined))`);
}

/** What the next dialog gives; without it the dialog is cancelled. */
export const pickNext = (page: Page, name: string) =>
  page.evaluate(`window.nextPick = ${JSON.stringify(name)}`);

export async function openPicked(page: Page, kind: 'folder' | 'file', name: string) {
  await pickNext(page, name);
  await page
    .getByRole('region', { name: 'Open a dashboard' })
    .getByRole('button', { name: kind === 'folder' ? 'Open folder…' : 'Open .simhubdash…' })
    .click();
  await expect(page.locator('[data-file-state]')).not.toHaveAttribute('data-file-state', 'opening');
}

export const setPermission = (page: Page, permission: string, answer = 'granted') =>
  page.evaluate(`
    sessionStorage.setItem('permission', ${JSON.stringify(permission)});
    sessionStorage.setItem('answer', ${JSON.stringify(answer)});
  `);

export const fileState = (page: Page, state: string) =>
  expect(page.locator('[data-file-state]')).toHaveAttribute('data-file-state', state);

/** What the page wrote and removed, in order, since it was loaded or this was last asked. */
export const changesOnDisk = (page: Page) => page.evaluate<string[]>('window.changes.splice(0)');

/** The user comes back to the page, and it has looked at the files. */
export async function comeBack(page: Page) {
  await page.evaluate(`window.dispatchEvent(new Event('focus'))`);
}
