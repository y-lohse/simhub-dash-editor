import { expect, it, vi } from 'vitest';
import type { DashboardPackage } from '../model/dashboard';
import { emptyPlace } from './known-files';
import { placeOf, type DiskFile, type Place } from './place';
import { createFileSaver, fileFailureReason } from './file-saver';
import { folder } from './test-fixtures/folder';

it('distinguishes a locked file from a full disk', () => {
  expect(fileFailureReason(new DOMException('', 'NoModificationAllowedError'))).toContain(
    'another program',
  );
  expect(fileFailureReason(new DOMException('', 'QuotaExceededError'))).toContain('disk is full');
});

it('finishes the current write before saving a change made during it', async () => {
  const dashboard = (BaseWidth: number): DashboardPackage => ({
    folderName: 'Dash',
    main: { fileName: 'Dash.djson', dashboard: { BaseWidth }, metadata: null, images: null },
    widgets: [],
    fonts: [],
    otherFiles: [],
  });
  const queryPermission = vi.fn(() => Promise.resolve<PermissionState>('granted'));
  let release = () => {};
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const writes: string[] = [];
  const disk: DiskFile[] = [];
  const place: Place = {
    ...placeOf({ ...folder, queryPermission }),
    list: () => Promise.resolve(disk),
    write: async (path, bytes) => {
      writes.push(new TextDecoder().decode(bytes));
      if (writes.length === 1) await blocked;
      const lastModified = writes.length;
      disk[0] = { path, lastModified, size: bytes.length, read: () => Promise.resolve(bytes) };
      return lastModified;
    },
  };
  const onSaved = vi.fn();
  const saver = createFileSaver(emptyPlace(place), dashboard(800), {
    onStatus: vi.fn(),
    onSaved,
    onLoaded: vi.fn(),
    onUnreadable: vi.fn(),
    persist: () => Promise.resolve(),
  });
  try {
    await vi.waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    const next = dashboard(900);
    saver.change(next);
    const saving = saver.save();
    expect(queryPermission).toHaveBeenCalledOnce();
    release();
    expect(await saving).toBe(true);
    expect(writes).toEqual([
      expect.stringContaining('"BaseWidth":800'),
      expect.stringContaining('"BaseWidth":900'),
    ]);
    expect(onSaved).toHaveBeenCalledExactlyOnceWith(next);
  } finally {
    saver.stop();
    release();
  }
});
