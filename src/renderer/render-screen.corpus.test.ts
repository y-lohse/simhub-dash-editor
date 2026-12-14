import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { expect, it } from 'vitest';
import { describeEachCorpusDashboard, type CorpusDashboard } from '../../scripts/corpus/corpus';
import type { Item } from '../model/dashboard';
import { readDashboardFolder, readSimhubdash } from '../model/dashboard-files';
import { parseDashboardFiles } from '../model/parse-package';
import { recordingContext } from './recording-context';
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
// when something inside it has a box.
function expectedPlaceholders(items: Item[]): number {
  return items.filter((item) => item.props['Visible'] !== false && hasBox(item)).length;
}

function hasBox(item: Item): boolean {
  if (item.kind === 'Layer') return (item.props.Childrens ?? []).some(hasBox);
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
        const { ctx, calls } = recordingContext();
        const { warnings } = renderScreen(ctx, base, file.dashboard, screen);
        const where = `${file.fileName} › ${screen.Name ?? '?'}`;
        expect(
          calls.filter((call) => call.op === 'strokeRect'),
          where,
        ).toHaveLength(expectedPlaceholders(screen.Items ?? []));
        for (const warning of warnings) {
          expect(warning, where).toMatch(/^The screen's background image ".+" \(Background\)/);
        }
      }
    }
  });
});
