import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { expect, it, vi } from 'vitest';
import { describeEachCorpusDashboard, type CorpusDashboard } from '../../scripts/corpus/corpus';
import type { Item } from '../model/dashboard';
import { readDashboardFolder, readSimhubdash } from '../model/dashboard-files';
import { parseDashboardFiles } from '../model/parse-package';
import { baseSize, renderScreen } from './render-screen';

function parseCorpusDashboard(dashboard: CorpusDashboard) {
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

// Counted independently of the renderer: every visible item gets one placeholder, a layer only
// when a visible item inside it has a box.
function expectedPlaceholders(items: Item[]): number {
  return items.filter(isDrawn).length;
}

function isDrawn(item: Item): boolean {
  if (item.props['Visible'] === false) return false;
  if (item.kind === 'Layer') return (item.props.Childrens ?? []).some(isDrawn);
  const props = new Map<string, unknown>(Object.entries(item.props));
  return ['Left', 'Top', 'Width', 'Height'].every((key) => typeof props.get(key) === 'number');
}

describeEachCorpusDashboard('renderScreen', (corpusDashboard) => {
  it('renders every screen of every dashboard file, each visible item as a placeholder', () => {
    const { main, widgets } = parseCorpusDashboard(corpusDashboard);
    for (const file of [main, ...widgets]) {
      const base = baseSize(file.dashboard);
      expect(base, file.fileName).not.toBeNull();
      if (base === null) continue;
      for (const screen of file.dashboard.Screens ?? []) {
        const ctx = createCanvas(base.width, base.height).getContext('2d');
        const strokeRect = vi.spyOn(ctx, 'strokeRect');
        const { warnings } = renderScreen(ctx, base, file.dashboard, screen);
        const where = `${file.fileName} › ${screen.Name ?? '?'}`;
        expect(strokeRect.mock.calls, where).toHaveLength(expectedPlaceholders(screen.Items ?? []));
        for (const warning of warnings) {
          expect(warning, where).toMatch(/^The screen's background image ".+" \(Background\)/);
        }
      }
    }
  });
});
