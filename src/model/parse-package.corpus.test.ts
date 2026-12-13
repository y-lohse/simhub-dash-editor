import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { expect, it } from 'vitest';
import { describeEachCorpusDashboard, type CorpusDashboard } from '../../scripts/corpus/corpus';
import type { DashboardFile, Item } from './dashboard';
import { readDashboardFolder, readSimhubdash, type DjsonFiles } from './dashboard-files';
import { parseDashboardFiles } from './parse-package';

function readCorpusDashboard(dashboard: CorpusDashboard) {
  const result =
    dashboard.kind === 'simhubdash'
      ? readSimhubdash(readFileSync(dashboard.path))
      : readDashboardFolder(
          readdirSync(dashboard.path, { recursive: true, encoding: 'utf8' })
            .map((path) => join(dashboard.path, path))
            .filter((path) => statSync(path).isFile())
            .map((path) => ({
              path: `${basename(dashboard.path)}/${relative(dashboard.path, path).split(sep).join('/')}`,
              bytes: readFileSync(path),
            })),
        );
  if (!result.ok) throw new Error(result.error.message);
  return result.files;
}

function parseCorpusDashboard(dashboard: CorpusDashboard) {
  const files = readCorpusDashboard(dashboard);
  const parsed = parseDashboardFiles(files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return { files, model: parsed.dashboardPackage, warnings: parsed.warnings };
}

// The raw side of every comparison below reads the JSON without the parser.

function rawJson(file: DjsonFiles): unknown {
  return JSON.parse(strFromU8(file.djson.bytes).replace(/^\uFEFF/, ''));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function isLegacy(file: DjsonFiles): boolean {
  return strFromU8(file.djson.bytes).includes('"$values"');
}

const modelsType = (name: string) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;
const containerTypes = [modelsType('Layer'), modelsType('GroupItem')];
const modelledKinds = [
  'TextItem',
  'RectangleItem',
  'EllipseItem',
  'ImageItem',
  'Layer',
  'GroupItem',
  'GradientItem',
  'LinearGaugeItem',
  'WidgetItem',
];

/** Every item of the raw JSON (screens, then Layer/GroupItem children), depth first. */
function rawItems(json: unknown): Record<string, unknown>[] {
  const walk = (items: unknown): Record<string, unknown>[] =>
    records(items).flatMap((item) => [
      item,
      ...(containerTypes.includes(String(item.$type)) ? walk(item.Childrens) : []),
    ]);
  return isRecord(json) ? records(json.Screens).flatMap((screen) => walk(screen.Items)) : [];
}

function modelItems(file: DashboardFile): Item[] {
  const walk = (items: Item[] | undefined): Item[] =>
    (items ?? []).flatMap((item) => [
      item,
      ...(item.kind === 'Layer' || item.kind === 'GroupItem' ? walk(item.props.Childrens) : []),
    ]);
  return (file.dashboard.Screens ?? []).flatMap((screen) => walk(screen.Items));
}

function countBy<T>(values: T[], key: (value: T) => string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[key(value)] = (counts[key(value)] ?? 0) + 1;
  return counts;
}

/** Writes a model wrapper (`{ kind, props }`) as its props, i.e. as the file had it. */
function unwrapped(_key: string, value: unknown): unknown {
  if (isRecord(value) && Object.keys(value).join() === 'kind,props') return value.props;
  return value;
}

function parsedFiles(model: { main: DashboardFile; widgets: DashboardFile[] }) {
  return [model.main, ...model.widgets];
}

function sourceOf(files: { main: DjsonFiles; widgets: DjsonFiles[] }, file: DashboardFile) {
  const source = [files.main, ...files.widgets].find(
    (candidate) => `${candidate.name}.djson` === file.fileName,
  );
  if (source === undefined) throw new Error(`No source for ${file.fileName}`);
  return source;
}

// Fonts whose family the corpus dashboards use by that name in TextItem.Font.
const knownFamilies: Record<string, string> = {
  'JetBrainsMono-VariableFont_wght.ttf': 'JetBrains Mono',
  'JetBrainsMono-Italic-VariableFont_wght.ttf': 'JetBrains Mono',
  'New_X_Digital_tfb.ttf': 'New X Digital tfb',
  'DroidSans.ttf': 'Droid Sans',
};

describeEachCorpusDashboard('parseDashboardFiles', (dashboard) => {
  it('parses; the only warnings are unsupported item types and legacy widgets', () => {
    const { files, warnings } = parseCorpusDashboard(dashboard);
    const legacy = files.widgets.filter(isLegacy).map((widget) => `"${widget.name}.djson"`);

    for (const warning of warnings) {
      expect(warning).toMatch(
        /: \d+ items? of type "[^"]+" cannot be edited or drawn yet; kept unchanged\.$|before 9\.9/,
      );
    }
    expect(
      warnings
        .filter((warning) => warning.includes('before 9.9'))
        .map((warning) => /^"[^"]+"/.exec(warning)?.[0]),
    ).toEqual(legacy);
  });

  it('classifies every item, matching a raw walk of the JSON', () => {
    const { files, model } = parseCorpusDashboard(dashboard);
    for (const file of parsedFiles(model)) {
      const raw = rawItems(rawJson(sourceOf(files, file)));
      const items = modelItems(file);

      expect(countBy(items, (item) => JSON.stringify(item.props.$type ?? null))).toEqual(
        countBy(raw, (item) => JSON.stringify(item.$type ?? null)),
      );
      for (const item of items) {
        const known = modelledKinds.find((kind) => item.props.$type === modelsType(kind));
        expect(item.kind).toBe(known ?? 'Opaque');
      }
    }
  });

  it('wraps every binding of a modelled item according to its Mode', () => {
    const { model } = parseCorpusDashboard(dashboard);
    const kindOfMode = (mode: unknown) =>
      mode === 2 ? 'Formula' : mode === 4 ? 'ColorGradient' : 'Opaque';
    for (const file of parsedFiles(model)) {
      for (const item of modelItems(file)) {
        if (item.kind === 'Opaque' || !isRecord(item.props)) continue;
        const props = item.props;
        const nested = (key: string) => {
          const value = props[key];
          return isRecord(value) ? value.Bindings : undefined;
        };
        for (const bindings of [props.Bindings, nested('BorderStyle'), nested('TextPadding')]) {
          for (const binding of Object.values(isRecord(bindings) ? bindings : {})) {
            expect(isRecord(binding) && Object.keys(binding)).toEqual(['kind', 'props']);
            if (!isRecord(binding) || !isRecord(binding.props)) continue;
            expect(binding.kind).toBe(kindOfMode(binding.props.Mode));
          }
        }
      }
    }
  });

  it('keeps every key and value of each file, in order', () => {
    const { files, model } = parseCorpusDashboard(dashboard);
    for (const file of parsedFiles(model)) {
      const source = sourceOf(files, file);
      expect(JSON.stringify(file.dashboard, unwrapped)).toBe(JSON.stringify(rawJson(source)));
      if (source.metadata !== undefined) {
        expect(JSON.stringify(file.metadata)).toBe(
          JSON.stringify(JSON.parse(strFromU8(source.metadata.bytes))),
        );
      }
    }
  });

  it('resolves every Images[] descriptor to its .ressources entry', () => {
    const { files, model } = parseCorpusDashboard(dashboard);
    for (const file of parsedFiles(model)) {
      const ressources = sourceOf(files, file).ressources;
      const entries = ressources === undefined ? {} : unzipSync(ressources.bytes);
      expect(file.images.map((image) => image.path).sort()).toEqual(Object.keys(entries).sort());

      for (const descriptor of file.dashboard.Images ?? []) {
        const entryName = `${String(descriptor.Name)}${String(descriptor.Extension)}`;
        const image = file.images.find((candidate) => candidate.path === entryName);
        expect(image?.bytes, entryName).toEqual(entries[entryName]);
        expect(image?.bytes.length).toBe(descriptor.Length);
      }
    }
  });

  it('parses every current-format widget and resolves every WidgetItem.FileName', () => {
    const { files, model } = parseCorpusDashboard(dashboard);
    const current = files.widgets.filter((widget) => !isLegacy(widget));
    expect(model.widgets.map((widget) => widget.fileName)).toEqual(
      current.map((widget) => `${widget.name}.djson`),
    );
    for (const widget of files.widgets.filter(isLegacy)) {
      expect(model.otherFiles).toContain(widget.djson);
    }

    const widgetNames = files.widgets.map((widget) => `${widget.name}.djson`.toLowerCase());
    for (const file of parsedFiles(model)) {
      for (const item of modelItems(file)) {
        if (item.kind === 'WidgetItem' && item.props.FileName !== undefined) {
          expect(widgetNames).toContain(item.props.FileName.toLowerCase());
        }
      }
    }
  });

  it('reads the family name of every font', () => {
    const { files, model } = parseCorpusDashboard(dashboard);
    expect(model.fonts.map((font) => font.path)).toEqual(files.fonts.map((font) => font.path));
    for (const font of model.fonts) {
      expect(font.family, font.path).toEqual(
        knownFamilies[basename(font.path)] ?? expect.stringMatching(/\S/),
      );
    }
  });
});
