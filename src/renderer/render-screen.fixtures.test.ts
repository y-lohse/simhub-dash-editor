import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { createCanvas, loadImage, type Canvas, type Image } from '@napi-rs/canvas';
import { describe, expect, it, vi } from 'vitest';
import {
  importCases,
  revisionEndurance,
  type FixtureDashboard,
} from '../../scripts/fixture/fixture-dashboards';
import type { DashboardFile, DashboardPackage, Item } from '../model/dashboard';
import { readDashboardFolder, readSimhubdash } from '../model/dashboard-files';
import { fileIdentity } from '../model/file-identity';
import { parseDashboardFiles } from '../model/parse-package';
import { cssColor } from './css-color';
import { loadDashboardImages, type LoadedImages } from './images';
import { baseSize, renderScreen, type ScreenAssets } from './render-screen';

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

const NO_FONTS = { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() };

function fixtureAssets(
  dashboardPackage: DashboardPackage,
  file: DashboardFile,
  images: ReadonlyMap<string, LoadedImages<Image>>,
): ScreenAssets<Image | Canvas> {
  return {
    fonts: NO_FONTS,
    images: images.get(fileIdentity(file))?.images ?? new Map(),
    widgetScreens: new Map(),
    layerCopies: new Map(),
    layerScreens: { below: [], above: [] },
    widgets: new Map(
      dashboardPackage.widgets.map((widget) => [
        widget.fileName.toLowerCase(),
        {
          dashboard: widget.dashboard,
          images: images.get(fileIdentity(widget))?.images ?? new Map(),
        },
      ]),
    ),
    createSurface(width, height) {
      const bitmap = createCanvas(width, height);
      return { bitmap, ctx: bitmap.getContext('2d') };
    },
  };
}

interface Expected {
  /** Opacity of every item drawn as a placeholder, in drawing order. */
  placeholders: number[];
  /** Opacity of every ImageItem drawn as its loaded image, in drawing order. */
  images: number[];
  /** Text of every TextItem that has some. */
  texts: string[];
  /** `BackgroundColor` of every RectangleItem. */
  rectangles: string[];
  /** Every EllipseItem: its fill, its stroke colour and thickness, and its opacity. */
  ellipses: { fill: string; stroke: string; thickness: number; opacity: number }[];
}

// Worked out independently of the renderer. A visible layer, or a GroupItem with a box, adds
// nothing but its items, under its opacity (every group of the fixture has ChildsPositioning 0, so
// its items keep their boxes); a TextItem draws its text instead of a placeholder; a RectangleItem
// paints its background instead of one; an EllipseItem fills its ellipse and strokes it when its
// thickness is above 0; an ImageItem draws its image when loaded, a placeholder when not, and neither
// when it names no image. The gradient is checked by pixels on Main. The fixture has no LinearGaugeItem.
function expectedDrawing(
  items: Item[],
  parentOpacity: number,
  assets: ScreenAssets<Image | Canvas>,
): Expected {
  const expected: Expected = {
    placeholders: [],
    images: [],
    texts: [],
    rectangles: [],
    ellipses: [],
  };
  for (const item of items) {
    const props = new Map<string, unknown>(Object.entries(item.props));
    if (props.get('Visible') === false) continue;
    const own = props.get('Opacity');
    const opacity =
      parentOpacity * (typeof own === 'number' ? Math.min(1, Math.max(0, own / 100)) : 1);
    if (item.kind === 'Layer' || item.kind === 'WidgetItem') {
      // Revision Endurance uses visible, opaque widgets at their native size, always on page 0.
      const widget =
        item.kind === 'WidgetItem'
          ? assets.widgets.get(item.props.FileName?.toLowerCase() ?? '')
          : undefined;
      const inner =
        item.kind === 'Layer'
          ? expectedDrawing(item.props.Childrens ?? [], opacity, assets)
          : expectedDrawing(widget?.dashboard.Screens?.[0]?.Items ?? [], opacity, {
              ...assets,
              images: widget?.images ?? new Map(),
            });
      expected.placeholders.push(...inner.placeholders);
      expected.images.push(...inner.images);
      expected.texts.push(...inner.texts);
      expected.rectangles.push(...inner.rectangles);
      expected.ellipses.push(...inner.ellipses);
      continue;
    }
    const hasBox = ['Left', 'Top', 'Width', 'Height'].every(
      (key) => typeof props.get(key) === 'number',
    );
    if (!hasBox) continue;
    if (item.kind === 'GroupItem') {
      const inner = expectedDrawing(item.props.Childrens ?? [], opacity, assets);
      expected.placeholders.push(...inner.placeholders);
      expected.images.push(...inner.images);
      expected.texts.push(...inner.texts);
      expected.rectangles.push(...inner.rectangles);
      expected.ellipses.push(...inner.ellipses);
      continue;
    }
    if (item.kind === 'ImageItem') {
      const name = item.props.Image;
      if (name === undefined || name === '') continue;
      (assets.images.has(name) ? expected.images : expected.placeholders).push(opacity);
      continue;
    }
    if (item.kind === 'RectangleItem') {
      expected.rectangles.push(item.props.BackgroundColor ?? '#00FFFFFF');
      continue;
    }
    if (item.kind === 'EllipseItem') {
      const { FillColor, EllipseColor, EllipseThickness } = item.props;
      if (FillColor === undefined || EllipseColor === undefined || EllipseThickness === undefined) {
        throw new Error(
          `Fixture EllipseItem "${item.props.Name ?? '?'}" lacks one of its three keys.`,
        );
      }
      expected.ellipses.push({
        fill: FillColor,
        stroke: EllipseColor,
        thickness: EllipseThickness,
        opacity,
      });
      continue;
    }
    if (item.kind === 'GradientItem') continue;
    if (item.kind !== 'TextItem') {
      expected.placeholders.push(opacity);
      continue;
    }
    const text = props.get('Text');
    if (typeof text === 'string' && text.trim() !== '') expected.texts.push(text);
  }
  return expected;
}

describe.each(revisionEndurance)('renderScreen: $id', (fixtureDashboard) => {
  it('renders every screen of every dashboard file: text items as text, image items as their images, rectangles, ellipses and gradients without a placeholder, embedded widgets inline, and unsupported items as placeholders', async () => {
    const dashboardPackage = parseFixtureDashboard(fixtureDashboard);
    const { main, widgets } = dashboardPackage;
    const images = await loadDashboardImages(dashboardPackage, (bytes) => loadImage(bytes));
    for (const file of [main, ...widgets]) {
      const assets = fixtureAssets(dashboardPackage, file, images);
      expect(images.get(fileIdentity(file))?.warnings, file.fileName).toEqual([]);
      expect([...assets.images.keys()].sort(), file.fileName).toEqual(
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
        const strokes: { style: string; width: number; opacity: number }[] = [];
        const stroke = ctx.stroke.bind(ctx);
        vi.spyOn(ctx, 'stroke').mockImplementation((...args: Parameters<typeof ctx.stroke>) => {
          strokes.push({
            style: typeof ctx.strokeStyle === 'string' ? ctx.strokeStyle : '',
            width: ctx.lineWidth,
            opacity: ctx.globalAlpha,
          });
          stroke(...args);
        });
        const drawnTexts: string[] = [];
        const fillText = ctx.fillText.bind(ctx);
        vi.spyOn(ctx, 'fillText').mockImplementation((text, x, y) => {
          drawnTexts.push(text);
          fillText(text, x, y);
        });
        const { warnings } = renderScreen(ctx, base, file.dashboard, screen, assets);
        const where = `${file.fileName} › ${screen.Name ?? '?'}`;
        const expected = expectedDrawing(screen.Items ?? [], 1, assets);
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
        const filled = [...expected.rectangles, ...expected.ellipses.map((e) => e.fill)];
        for (const color of new Set(filled)) {
          const wanted = filled.filter((c) => c === color).length;
          const style = asFillStyle(color);
          expect(
            fills.filter((f) => f === style).length,
            `${where}: ${color}`,
          ).toBeGreaterThanOrEqual(wanted);
        }
        // Exactly: only an ellipse strokes a path.
        const stroked = expected.ellipses.filter((e) => e.thickness > 0);
        expect(strokes, `${where}: strokes`).toHaveLength(stroked.length);
        stroked.forEach((e, index) => {
          expect(strokes[index]?.style, where).toBe(asFillStyle(e.stroke));
          expect(strokes[index]?.width, where).toBe(e.thickness);
          expect(strokes[index]?.opacity, where).toBeCloseTo(e.opacity, 5);
        });
        const drawn = drawnTexts.join('');
        for (const text of expected.texts) {
          // Its first word, as wrapping may split the rest over several lines.
          expect(drawn, where).toContain(text.trim().split(/\s+/)[0]);
        }
        if (file === main && screen.Name === 'Main') {
          const green = ctx.getImageData(200, 715, 1, 1).data;
          const red = ctx.getImageData(599, 715, 1, 1).data;
          expect(green[1], `${where}: stint starts green`).toBeGreaterThan(120);
          expect(green[0], `${where}: stint starts without red`).toBeLessThan(30);
          expect(red[0], `${where}: stint ends red`).toBeGreaterThan(135);
          expect(red[1], `${where}: stint ends without green`).toBeLessThan(55);
        }
        expect(warnings, where).toEqual([]);
      }
    }
  });
});

describe('renderScreen: Import cases', () => {
  it('draws the outer widget’s own .ressources image and reaches the inner widget', async () => {
    const dashboardPackage = parseFixtureDashboard(importCases);
    const { main } = dashboardPackage;
    const images = await loadDashboardImages(dashboardPackage, (bytes) => loadImage(bytes));
    const base = baseSize(main.dashboard);
    const screen = main.dashboard.Screens?.[0];
    if (base === null || screen === undefined) throw new Error('Import cases needs a main screen');
    const ctx = createCanvas(base.width, base.height).getContext('2d');
    const { warnings } = renderScreen(
      ctx,
      base,
      main.dashboard,
      screen,
      fixtureAssets(dashboardPackage, main, images),
    );
    const pixel = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data];
    // The .ressources PNG has a red top-left pixel and blue top-right pixel.
    expect(pixel(20, 40)).toEqual([255, 0, 0, 255]);
    expect(pixel(59, 40)).toEqual([0, 0, 255, 255]);
    expect(pixel(60, 40)).toEqual([0, 0, 0, 255]);
    expect(pixel(20, 140)).toEqual([255, 0, 255, 255]);
    expect(warnings).toEqual([expect.stringMatching(/Missing widget\.djson.*missing/)]);
  });
});
