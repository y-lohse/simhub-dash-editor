import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { revisionEndurance, type FixtureDashboard } from '../../scripts/fixture/fixture-dashboards';
import { readDashboardFolder, readSimhubdash } from '../model/dashboard-files';
import { parseDashboardFiles } from '../model/parse-package';
import { faceDescriptors, type LoadedFonts } from './font-faces';
import { fontWarnings } from './font-resolution';

function parseFixtureDashboard(dashboard: FixtureDashboard) {
  const read =
    dashboard.kind === 'simhubdash'
      ? readSimhubdash(new Uint8Array(readFileSync(dashboard.path)))
      : readDashboardFolder(
          readdirSync(dashboard.path, { recursive: true, encoding: 'utf8' })
            .map((path) => join(dashboard.path, path))
            .filter((path) => statSync(path).isFile())
            .map((path) => ({
              path: `${basename(dashboard.path)}/${relative(dashboard.path, path).split(sep).join('/')}`,
              bytes: new Uint8Array(readFileSync(path)),
            })),
        );
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.dashboardPackage;
}

/** As if the browser had loaded every font whose family import could read. */
function allLoaded(fonts: { family: string | null }[]): LoadedFonts {
  const families = new Map<string, string>();
  for (const { family } of fonts) if (family !== null) families.set(family.toLowerCase(), family);
  return {
    families,
    simhubNames: new Map(),
    offered: [],
    lineMetrics: new Map(),
    weights: new Map(),
    faces: [],
    warnings: [],
  };
}

const expectedDescriptors: Record<string, ReturnType<typeof faceDescriptors>> = {
  'JetBrainsMono-VariableFont_wght.ttf': { weight: '100 800', style: 'normal' },
  'JetBrainsMono-Italic-VariableFont_wght.ttf': { weight: '100 800', style: 'italic' },
};

describe.each(revisionEndurance)('fonts: $id', (dashboard) => {
  it('reads the weight and style of every font', () => {
    for (const font of parseFixtureDashboard(dashboard).fonts) {
      const name = font.path.split('/').pop() ?? font.path;
      expect(name in expectedDescriptors, name).toBe(true);
      expect(faceDescriptors(font.bytes), name).toEqual(expectedDescriptors[name]);
    }
  });

  it('has no font warning: every text item uses the bundled family', () => {
    const dashboardPackage = parseFixtureDashboard(dashboard);
    expect(fontWarnings(dashboardPackage, allLoaded(dashboardPackage.fonts))).toEqual([]);
  });
});
