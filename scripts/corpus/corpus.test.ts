import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { describeEachCorpusDashboard, listCorpusDashboards } from './corpus';

describe('listCorpusDashboards', () => {
  let dir = '';

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('lists dashboard folders and .simhubdash files of every source, including local/', () => {
    dir = mkdtempSync(join(tmpdir(), 'corpus-'));
    mkdirSync(join(dir, 'source-a', 'Dash One'), { recursive: true });
    writeFileSync(join(dir, 'source-a', 'Two.simhubdash'), '');
    writeFileSync(join(dir, 'source-a', 'notes.txt'), '');
    writeFileSync(join(dir, 'source-a', '.corpus-source.json'), '');
    writeFileSync(join(dir, 'source-a', '.DS_Store'), '');
    mkdirSync(join(dir, 'local', 'Stock'), { recursive: true });
    writeFileSync(join(dir, 'local', 'Other.SIMHUBDASH'), '');
    mkdirSync(join(dir, '.download', 'partial'), { recursive: true });
    writeFileSync(join(dir, 'stray.simhubdash'), '');

    expect(listCorpusDashboards(dir)).toEqual([
      {
        id: 'local/Other.SIMHUBDASH',
        path: join(dir, 'local', 'Other.SIMHUBDASH'),
        kind: 'simhubdash',
      },
      { id: 'local/Stock', path: join(dir, 'local', 'Stock'), kind: 'folder' },
      { id: 'source-a/Dash One', path: join(dir, 'source-a', 'Dash One'), kind: 'folder' },
      {
        id: 'source-a/Two.simhubdash',
        path: join(dir, 'source-a', 'Two.simhubdash'),
        kind: 'simhubdash',
      },
    ]);
  });

  it('returns nothing when the corpus folder does not exist', () => {
    dir = mkdtempSync(join(tmpdir(), 'corpus-'));

    expect(listCorpusDashboards(join(dir, 'missing'))).toEqual([]);
  });
});

describeEachCorpusDashboard('corpus dashboard', (dashboard) => {
  if (dashboard.kind === 'folder') {
    it('contains a .djson file', () => {
      expect(readdirSync(dashboard.path).some((name) => name.endsWith('.djson'))).toBe(true);
    });
  } else {
    it('is a zip file', () => {
      expect(readFileSync(dashboard.path).subarray(0, 4)).toEqual(
        Buffer.from('PK\x03\x04', 'latin1'),
      );
    });
  }
});
