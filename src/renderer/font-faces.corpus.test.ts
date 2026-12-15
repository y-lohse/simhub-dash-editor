import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { expect, it } from 'vitest';
import { describeEachCorpusDashboard, type CorpusDashboard } from '../../scripts/corpus/corpus';
import { readDashboardFolder, readSimhubdash } from '../model/dashboard-files';
import { parseDashboardFiles } from '../model/parse-package';
import { faceDescriptors, type LoadedFonts } from './font-faces';
import { fontWarnings } from './font-resolution';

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

/** As if the browser had loaded every font whose family import could read. */
function allLoaded(fonts: { family: string | null }[]): LoadedFonts {
  const families = new Map<string, string>();
  for (const { family } of fonts) if (family !== null) families.set(family.toLowerCase(), family);
  return { families, lineMetrics: new Map(), faces: [], warnings: [] };
}

const expectedDescriptors: Record<string, ReturnType<typeof faceDescriptors>> = {
  'JetBrainsMono-VariableFont_wght.ttf': { weight: '100 800', style: 'normal' },
  'JetBrainsMono-Italic-VariableFont_wght.ttf': { weight: '100 800', style: 'italic' },
  'D-DINCondensed-Bold.ttf': { weight: '700', style: 'normal' },
  'New_X_Digital_tfb.ttf': { weight: '400', style: 'normal' },
  'MaterialIcons-Regular.ttf': { weight: '400', style: 'normal' },
};

const notLoaded = (file: string, count: number, font: string, loaded: string) =>
  `${file}: ${String(count)} text items have Font "${font}", which is not one of the dashboard's loaded fonts (${loaded}); drawn with sans-serif.`;
const dDin = (file: string, count: number) =>
  notLoaded(file, count, 'D-DIN DINCondensed', 'D-DIN Condensed, New X Digital tfb');
const arial = (file: string, count: number) => notLoaded(file, count, 'Arial', 'none');

// Every distinct font problem the corpus has; the dashboards not listed have none.
const expectedWarnings: Record<string, string[]> = {
  'blumlaut-simhub-dashes/IC-7': [
    dDin('IC-7.djson', 160),
    dDin('BlumAlerts.djson', 9),
    dDin('DoubleHeroWidget.djson', 25),
    dDin('HeroWidgets.djson', 46),
    dDin('TyreInfos.djson', 48),
  ],
  'blumlaut-simhub-dashes/UC-10': [
    dDin('Haltech UC-10.djson', 97),
    dDin('BlumAlerts.djson', 9),
    dDin('DoubleHeroWidget.djson', 29),
    dDin('HeroWidgets.djson', 46),
    dDin('TyreInfos.djson', 48),
  ],
  'blumlaut-simhub-dashes/Porsche 992 GT3 Cup': [
    arial('Porsche 992 GT3 Cup.djson', 6),
    arial('BrakeBias.djson', 2),
    arial('CommonItems.djson', 16),
    arial('FuelAlarm.djson', 2),
    arial('HazardWarn.djson', 2),
    arial('LeftWidget.djson', 34),
    arial('PITLIMITER_OVERLAY.djson', 3),
    arial('RightWidget.djson', 28),
    arial('TyreWidget.djson', 5),
  ],
  'blumlaut-simhub-dashes/Idle Screen.simhubdash': [
    notLoaded('Button Hub.djson', 2, 'Global User Interface', 'Material Icons'),
    notLoaded('Button Hub.djson', 16, 'Segoe UI', 'Material Icons'),
  ],
};

describeEachCorpusDashboard('fonts', (dashboard) => {
  it('reads the weight and style of every font', () => {
    for (const font of parseCorpusDashboard(dashboard).fonts) {
      const name = font.path.split('/').pop() ?? font.path;
      expect(name in expectedDescriptors, name).toBe(true);
      expect(faceDescriptors(font.bytes), name).toEqual(expectedDescriptors[name]);
    }
  });

  it('warns about every text item whose font is not bundled, and only those', () => {
    const dashboardPackage = parseCorpusDashboard(dashboard);
    const warnings = fontWarnings(dashboardPackage, allLoaded(dashboardPackage.fonts));
    expect(warnings).toEqual(expectedWarnings[dashboard.id] ?? []);
  });
});
