import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readDashboardFolder, readSimhubdash, type ReadResult } from './dashboard-files';

// Minimal corpus lookup until the shared corpus helper from #3 lands.
const corpusDir = join(import.meta.dirname, '../../corpus');

interface CorpusEntry {
  path: string;
  kind: 'package' | 'folder';
}

function findCorpusEntries(dir: string): CorpusEntry[] {
  const names = readdirSync(dir);
  const entries: CorpusEntry[] = names.some((name) => name.endsWith('.djson'))
    ? [{ path: dir, kind: 'folder' }]
    : [];
  for (const name of names) {
    const path = join(dir, name);
    if (name.endsWith('.simhubdash')) entries.push({ path, kind: 'package' });
    else if (name !== '.git' && name !== '_Backups' && statSync(path).isDirectory())
      entries.push(...findCorpusEntries(path));
  }
  return entries;
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .map((path) => join(dir, path))
    .filter((path) => statSync(path).isFile());
}

function read(entry: CorpusEntry): ReadResult {
  if (entry.kind === 'package') return readSimhubdash(readFileSync(entry.path));
  const root = join(entry.path, '..');
  return readDashboardFolder(
    listFiles(entry.path).map((path) => ({
      path: relative(root, path),
      bytes: readFileSync(path),
    })),
  );
}

const entries = existsSync(corpusDir) ? findCorpusEntries(corpusDir) : [];

describe.skipIf(entries.length === 0)('corpus dashboards', () => {
  it.each(entries.map((entry) => [relative(corpusDir, entry.path), entry] as const))(
    'reads %s',
    (_name, entry) => {
      const result = read(entry);
      if (!result.ok) throw new Error(result.error.message);
      const { main, widgets, fonts, otherFiles } = result.files;
      const allPaths = [main, ...widgets]
        .flatMap((dash) => [dash.djson, dash.metadata, dash.ressources, dash.thumbnail])
        .concat(fonts, otherFiles)
        .flatMap((file) => (file === undefined ? [] : [file.path]));

      expect(main.djson.bytes.length).toBeGreaterThan(0);
      expect(
        otherFiles.map((file) => file.path).filter((path) => /^[^/]+\.djson$/.test(path)),
      ).toEqual([]);
      expect(allPaths.filter((path) => path.startsWith('_Backups/'))).toEqual([]);
      expect(allPaths.filter((path) => basename(path) === '.DS_Store')).toEqual([]);
    },
  );
});
