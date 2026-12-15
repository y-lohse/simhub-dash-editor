import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  importCases,
  revisionEndurance,
  type FixtureDashboard,
} from '../../scripts/fixture/fixture-dashboards';
import { readDashboardFolder, readSimhubdash, type DjsonFiles } from './dashboard-files';

function listFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .map((path) => join(dir, path))
    .filter((path) => statSync(path).isFile());
}

/** The dashboard's files, with paths relative to its folder, listed without the reader. */
function inputFiles(dashboard: FixtureDashboard): { path: string; bytes: Uint8Array }[] {
  if (dashboard.kind === 'simhubdash') {
    return Object.entries(unzipSync(readFileSync(dashboard.path)))
      .map(([path, bytes]) => ({ path: path.replaceAll('\\', '/'), bytes }))
      .filter((file) => !file.path.endsWith('/'))
      .map((file) => ({ ...file, path: file.path.slice(file.path.indexOf('/') + 1) }));
  }
  return listFiles(dashboard.path).map((path) => ({
    path: relative(dashboard.path, path).split(sep).join('/'),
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

describe.each([...revisionEndurance, importCases])('dashboard files: $id', (dashboard) => {
  it('reads every file into the right place', () => {
    const input = inputFiles(dashboard);
    const result =
      dashboard.kind === 'simhubdash'
        ? readSimhubdash(readFileSync(dashboard.path))
        : readDashboardFolder(
            input.map((file) => ({ ...file, path: `${basename(dashboard.path)}/${file.path}` })),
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
  });
});

describe('dashboard files: Import cases', () => {
  it('finds the main dashboard by its .metadata when it is not named after its folder', () => {
    const result = readDashboardFolder(
      inputFiles(importCases).map((file) => ({ ...file, path: `Import cases/${file.path}` })),
    );
    if (!result.ok) throw new Error(result.error.message);

    expect(result.files.folderName).toBe('Import cases');
    expect(result.files.main.name).toBe('Main dash');
    expect(result.files.widgets.map((widget) => widget.name).sort()).toEqual([
      'Inner widget',
      'Outer widget',
    ]);
  });
});
