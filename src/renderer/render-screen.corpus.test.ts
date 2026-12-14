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

// Worked out independently of the renderer: the opacity of every item drawn as a placeholder, in
// drawing order. A visible layer, or a GroupItem with a box, adds no placeholder but its items,
// under its opacity (every corpus group has ChildsPositioning 0, so its items keep their boxes).
function expectedOpacities(items: Item[], parentOpacity: number): number[] {
  return items.flatMap((item) => {
    const props = new Map<string, unknown>(Object.entries(item.props));
    if (props.get('Visible') === false) return [];
    const own = props.get('Opacity');
    const opacity =
      parentOpacity * (typeof own === 'number' ? Math.min(1, Math.max(0, own / 100)) : 1);
    if (item.kind === 'Layer') return expectedOpacities(item.props.Childrens ?? [], opacity);
    const hasBox = ['Left', 'Top', 'Width', 'Height'].every(
      (key) => typeof props.get(key) === 'number',
    );
    if (!hasBox) return [];
    if (item.kind === 'GroupItem') return expectedOpacities(item.props.Childrens ?? [], opacity);
    return [opacity];
  });
}

describeEachCorpusDashboard('renderScreen', (corpusDashboard) => {
  it('renders every screen of every dashboard file, each visible item in a visible layer or group as a placeholder', () => {
    const { main, widgets } = parseCorpusDashboard(corpusDashboard);
    for (const file of [main, ...widgets]) {
      const base = baseSize(file.dashboard);
      expect(base, file.fileName).not.toBeNull();
      if (base === null) continue;
      for (const screen of file.dashboard.Screens ?? []) {
        const ctx = createCanvas(base.width, base.height).getContext('2d');
        const opacities: number[] = [];
        vi.spyOn(ctx, 'strokeRect').mockImplementation(() => {
          opacities.push(ctx.globalAlpha);
        });
        const { warnings } = renderScreen(ctx, base, file.dashboard, screen);
        const where = `${file.fileName} › ${screen.Name ?? '?'}`;
        const expected = expectedOpacities(screen.Items ?? [], 1);
        expect(opacities, where).toHaveLength(expected.length);
        expected.forEach((opacity, index) => {
          expect(opacities[index], where).toBeCloseTo(opacity, 5);
        });
        for (const warning of warnings) {
          expect(warning, where).toMatch(/^The screen's background image ".+" \(Background\)/);
        }
      }
    }
  });
});
