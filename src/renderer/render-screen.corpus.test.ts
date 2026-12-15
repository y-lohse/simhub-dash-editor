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

const NO_FONTS = { families: new Map(), lineMetrics: new Map() };

interface Expected {
  /** Opacity of every item drawn as a placeholder, in drawing order. */
  placeholders: number[];
  /** Text of every TextItem that has some. */
  texts: string[];
}

// Worked out independently of the renderer. A visible layer, or a GroupItem with a box, adds
// nothing but its items, under its opacity (every corpus group has ChildsPositioning 0, so its
// items keep their boxes); a TextItem draws its text instead of a placeholder.
function expectedDrawing(items: Item[], parentOpacity: number): Expected {
  const expected: Expected = { placeholders: [], texts: [] };
  for (const item of items) {
    const props = new Map<string, unknown>(Object.entries(item.props));
    if (props.get('Visible') === false) continue;
    const own = props.get('Opacity');
    const opacity =
      parentOpacity * (typeof own === 'number' ? Math.min(1, Math.max(0, own / 100)) : 1);
    if (item.kind === 'Layer') {
      const inner = expectedDrawing(item.props.Childrens ?? [], opacity);
      expected.placeholders.push(...inner.placeholders);
      expected.texts.push(...inner.texts);
      continue;
    }
    const hasBox = ['Left', 'Top', 'Width', 'Height'].every(
      (key) => typeof props.get(key) === 'number',
    );
    if (!hasBox) continue;
    if (item.kind === 'GroupItem') {
      const inner = expectedDrawing(item.props.Childrens ?? [], opacity);
      expected.placeholders.push(...inner.placeholders);
      expected.texts.push(...inner.texts);
      continue;
    }
    if (item.kind !== 'TextItem') {
      expected.placeholders.push(opacity);
      continue;
    }
    const text = props.get('Text');
    if (typeof text === 'string' && text.trim() !== '') expected.texts.push(text);
  }
  return expected;
}

describeEachCorpusDashboard('renderScreen', (corpusDashboard) => {
  it('renders every screen of every dashboard file: text items as text, other items in a visible layer or group as placeholders', () => {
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
        const drawnTexts: string[] = [];
        const fillText = ctx.fillText.bind(ctx);
        vi.spyOn(ctx, 'fillText').mockImplementation((text, x, y) => {
          drawnTexts.push(text);
          fillText(text, x, y);
        });
        const { warnings } = renderScreen(ctx, base, file.dashboard, screen, NO_FONTS);
        const where = `${file.fileName} › ${screen.Name ?? '?'}`;
        const expected = expectedDrawing(screen.Items ?? [], 1);
        expect(opacities, where).toHaveLength(expected.placeholders.length);
        expected.placeholders.forEach((opacity, index) => {
          expect(opacities[index], where).toBeCloseTo(opacity, 5);
        });
        const drawn = drawnTexts.join('');
        for (const text of expected.texts) {
          // Its first word, as wrapping may split the rest over several lines.
          expect(drawn, where).toContain(text.trim().split(/\s+/)[0]);
        }
        for (const warning of warnings) {
          expect(warning, where).toMatch(
            /^The screen's background image ".+" \(Background\)|has a text shadow|uses UseMonospacedText/,
          );
        }
      }
    }
  });
});
