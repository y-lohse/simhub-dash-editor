function unexpected(): never {
  throw new Error('The test must supply disk access through its Place');
}

export const folder = {
  kind: 'directory',
  name: 'Dash',
  queryPermission: () => Promise.resolve<PermissionState>('granted'),
  requestPermission: unexpected,
  isSameEntry: unexpected,
  getDirectoryHandle: unexpected,
  getFileHandle: unexpected,
  removeEntry: unexpected,
  resolve: unexpected,
  entries: unexpected,
  keys: unexpected,
  values: unexpected,
  [Symbol.asyncIterator]: unexpected,
} satisfies FileSystemDirectoryHandle;
