import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readDashboardFolder, readSimhubdash, type DjsonFiles } from './dashboard-files';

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

/** The entry's files, with paths relative to the dashboard folder, listed without the reader. */
function inputFiles(entry: CorpusEntry): { path: string; bytes: Uint8Array }[] {
  if (entry.kind === 'package') {
    return Object.entries(unzipSync(readFileSync(entry.path)))
      .map(([path, bytes]) => ({ path: path.replaceAll('\\', '/'), bytes }))
      .filter((file) => !file.path.endsWith('/'))
      .map((file) => ({ ...file, path: file.path.slice(file.path.indexOf('/') + 1) }));
  }
  return listFiles(entry.path).map((path) => ({
    path: relative(entry.path, path).split(sep).join('/'),
    bytes: readFileSync(path),
  }));
}

const isMeantToBeDropped = (path: string) =>
  path.startsWith('_Backups/') || basename(path) === '.DS_Store';

const sidecars = [
  ['metadata', 'metadata'],
  ['ressources', 'ressources'],
  ['carclasses', 'carclasses'],
  ['thumbnail', 'png'],
] as const;

function outputPaths(dash: DjsonFiles): string[] {
  return [dash.djson, ...sidecars.map(([field]) => dash[field]), ...dash.screenPreviews].flatMap(
    (file) => (file === undefined ? [] : [file.path]),
  );
}

const entries = existsSync(corpusDir) ? findCorpusEntries(corpusDir) : [];

describe.skipIf(entries.length === 0)('corpus dashboards', () => {
  it.each(entries.map((entry) => [relative(corpusDir, entry.path), entry] as const))(
    'reads %s',
    (_name, entry) => {
      const input = inputFiles(entry);
      const result =
        entry.kind === 'package'
          ? readSimhubdash(readFileSync(entry.path))
          : readDashboardFolder(
              input.map((file) => ({ ...file, path: `${basename(entry.path)}/${file.path}` })),
            );
      if (!result.ok) throw new Error(result.error.message);
      const { main, widgets, fonts, otherFiles } = result.files;
      const dashboards = [main, ...widgets];
      const inputPaths = input.map((file) => file.path);

      expect(result.warnings).toEqual([]);
      expect(
        dashboards
          .flatMap(outputPaths)
          .concat(
            fonts.map((file) => file.path),
            otherFiles.map((file) => file.path),
          )
          .sort(),
      ).toEqual(inputPaths.filter((path) => !isMeantToBeDropped(path)).sort());

      for (const dash of dashboards) {
        for (const [field, suffix] of sidecars) {
          const path = `${dash.name}.djson.${suffix}`;
          expect(dash[field]?.path).toBe(inputPaths.includes(path) ? path : undefined);
        }
      }

      if (inputPaths.some((path) => /^[^/]+\.djson\.metadata$/.test(path))) {
        expect(main.metadata).toBeDefined();
      }
    },
  );
});
