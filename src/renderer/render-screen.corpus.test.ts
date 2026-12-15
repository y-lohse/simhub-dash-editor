import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { createCanvas, loadImage, type Image } from '@napi-rs/canvas';
import { expect, it, vi } from 'vitest';
import { describeEachCorpusDashboard, type CorpusDashboard } from '../../scripts/corpus/corpus';
import type { Item } from '../model/dashboard';
import { readDashboardFolder, readSimhubdash } from '../model/dashboard-files';
import { parseDashboardFiles } from '../model/parse-package';
import { cssColor } from './css-color';
import { loadImages, type LoadedImage } from './images';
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
  /** Opacity of every ImageItem drawn as its loaded image, in drawing order. */
  images: number[];
  /** Text of every TextItem that has some. */
  texts: string[];
  /** `BackgroundColor` of every RectangleItem. */
  rectangles: string[];
}

// Worked out independently of the renderer. A visible layer, or a GroupItem with a box, adds
// nothing but its items, under its opacity (every corpus group has ChildsPositioning 0, so its
// items keep their boxes); a TextItem draws its text instead of a placeholder; a RectangleItem
// paints its background instead of one; an ImageItem draws its image when loaded, a placeholder when not,
// and neither when it names no image.
function expectedDrawing(
  items: Item[],
  parentOpacity: number,
  images: ReadonlyMap<string, LoadedImage<Image>>,
): Expected {
  const expected: Expected = { placeholders: [], images: [], texts: [], rectangles: [] };
  for (const item of items) {
    const props = new Map<string, unknown>(Object.entries(item.props));
    if (props.get('Visible') === false) continue;
    const own = props.get('Opacity');
    const opacity =
      parentOpacity * (typeof own === 'number' ? Math.min(1, Math.max(0, own / 100)) : 1);
    if (item.kind === 'Layer') {
      const inner = expectedDrawing(item.props.Childrens ?? [], opacity, images);
      expected.placeholders.push(...inner.placeholders);
      expected.images.push(...inner.images);
      expected.texts.push(...inner.texts);
      expected.rectangles.push(...inner.rectangles);
      continue;
    }
    const hasBox = ['Left', 'Top', 'Width', 'Height'].every(
      (key) => typeof props.get(key) === 'number',
    );
    if (!hasBox) continue;
    if (item.kind === 'GroupItem') {
      const inner = expectedDrawing(item.props.Childrens ?? [], opacity, images);
      expected.placeholders.push(...inner.placeholders);
      expected.images.push(...inner.images);
      expected.texts.push(...inner.texts);
      expected.rectangles.push(...inner.rectangles);
      continue;
    }
    if (item.kind === 'ImageItem') {
      const name = item.props.Image;
      if (name === undefined || name === '') continue;
      (images.has(name) ? expected.images : expected.placeholders).push(opacity);
      continue;
    }
    if (item.kind === 'RectangleItem') {
      expected.rectangles.push(item.props.BackgroundColor ?? '#00FFFFFF');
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
  it('renders every screen of every dashboard file: text items as text, image items as their images, rectangles without a placeholder, other items in a visible layer or group as placeholders', async () => {
    const { main, widgets } = parseCorpusDashboard(corpusDashboard);
    for (const file of [main, ...widgets]) {
      const images = await loadImages(file, (bytes) => loadImage(bytes));
      expect(images.warnings, file.fileName).toEqual([]);
      expect([...images.images.keys()].sort(), file.fileName).toEqual(
        (file.dashboard.Images ?? []).map((image) => image.Name).sort(),
      );
      const base = baseSize(file.dashboard);
      expect(base, file.fileName).not.toBeNull();
      if (base === null) continue;
      for (const screen of file.dashboard.Screens ?? []) {
        const ctx = createCanvas(base.width, base.height).getContext('2d');
        const opacities: Record<'placeholders' | 'images', number[]> = {
          placeholders: [],
          images: [],
        };
        vi.spyOn(ctx, 'strokeRect').mockImplementation(() => {
          opacities.placeholders.push(ctx.globalAlpha);
        });
        vi.spyOn(ctx, 'drawImage').mockImplementation(() => {
          opacities.images.push(ctx.globalAlpha);
        });
        const fills: string[] = [];
        const fill = ctx.fill.bind(ctx);
        vi.spyOn(ctx, 'fill').mockImplementation((...args: Parameters<typeof ctx.fill>) => {
          fills.push(typeof ctx.fillStyle === 'string' ? ctx.fillStyle : '');
          fill(...args);
        });
        const drawnTexts: string[] = [];
        const fillText = ctx.fillText.bind(ctx);
        vi.spyOn(ctx, 'fillText').mockImplementation((text, x, y) => {
          drawnTexts.push(text);
          fillText(text, x, y);
        });
        const { warnings } = renderScreen(ctx, base, file.dashboard, screen, {
          fonts: NO_FONTS,
          images: images.images,
        });
        const where = `${file.fileName} › ${screen.Name ?? '?'}`;
        const expected = expectedDrawing(screen.Items ?? [], 1, images.images);
        for (const drawn of ['placeholders', 'images'] as const) {
          expect(opacities[drawn], `${where}: ${drawn}`).toHaveLength(expected[drawn].length);
          expected[drawn].forEach((opacity, index) => {
            expect(opacities[drawn][index], where).toBeCloseTo(opacity, 5);
          });
        }
        // At least: borders and other items can fill the same colour too.
        const asFillStyle = (color: string) => {
          const scratch = createCanvas(1, 1).getContext('2d');
          scratch.fillStyle = cssColor(color) ?? '';
          return scratch.fillStyle;
        };
        for (const color of new Set(expected.rectangles)) {
          const wanted = expected.rectangles.filter((c) => c === color).length;
          const style = asFillStyle(color);
          expect(
            fills.filter((f) => f === style).length,
            `${where}: ${color}`,
          ).toBeGreaterThanOrEqual(wanted);
        }
        const drawn = drawnTexts.join('');
        for (const text of expected.texts) {
          // Its first word, as wrapping may split the rest over several lines.
          expect(drawn, where).toContain(text.trim().split(/\s+/)[0]);
        }
        for (const warning of warnings) {
          expect(warning, where).toMatch(
            /^The screen's background image ".+" \(Background\)|^ImageItem ".+" has no Image;|has a text shadow|uses UseMonospacedText/,
          );
        }
      }
    }
  });
});
