// The part of the File System Access API that only Chromium has, which TypeScript's types leave out.
interface FileSystemHandle {
  queryPermission(descriptor: { mode: 'readwrite' }): Promise<PermissionState>;
  /** Needs a click, a key press or a drop just before. */
  requestPermission(descriptor: { mode: 'readwrite' }): Promise<PermissionState>;
}

interface DataTransferItem {
  /** Undefined for a file made by a script. */
  getAsFileSystemHandle?(): Promise<
    FileSystemDirectoryHandle | FileSystemFileHandle | null | undefined
  >;
}

interface Window {
  showDirectoryPicker?(options: {
    id: string;
    mode: 'readwrite';
  }): Promise<FileSystemDirectoryHandle>;
  showOpenFilePicker?(options: {
    id: string;
    types: { description: string; accept: Record<string, string[]> }[];
  }): Promise<FileSystemFileHandle[]>;
}
