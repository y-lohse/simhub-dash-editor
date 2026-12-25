import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { DashboardPackage, Item } from './dashboard';
import { FILE_IDENTITY, ITEM_ID, SCREEN_IDENTITY, VARIABLE_IDENTITY } from './dashboard';
import { readDashboardFolder, readSimhubdash } from './dashboard-files';
import {
  addWidget,
  deleteWidget,
  duplicateWidget,
  renameWidget,
  widgetNameProblem,
  widgetsByFormula,
  withCurrentNames,
} from './edit-widgets';
import { writeDashboardFolder, writeSimhubdash } from './export-package';
import { newDashboard } from './new-dashboard';
import { parseDashboardFiles } from './parse-package';
import { withoutIds } from './test-fixtures/without-ids';
import { countWidgetUses } from './widget-uses';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const LAYER_ID = '0d5f6a0e-0000-4000-8000-000000000001';
const ITEM_GUID = '0d5f6a0e-0000-4000-8000-000000000002';

const widget = (FileName: string, props = {}) => ({
  $type: `${MODELS}.WidgetItem, SimHub.Plugins`,
  Name: 'w',
  FileName,
  ...props,
});
const group = (...Childrens: object[]) => ({
  $type: `${MODELS}.GroupItem, SimHub.Plugins`,
  Name: 'g',
  Childrens,
});
const unknown = (...Childrens: object[]) => ({ $type: 'Some.Holder, Plugin', Childrens });
const djson = (Screens: object[], rest = {}) => ({ Version: 2, Screens, ...rest });

function parse(read: ReturnType<typeof readDashboardFolder>) {
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return {
    dashboardPackage: parsed.dashboardPackage,
    warnings: [...read.warnings, ...parsed.warnings],
  };
}
const open = (files: Record<string, object | Uint8Array>) =>
  parse(
    readDashboardFolder(
      Object.entries(files).map(([path, content]) => ({
        path: `Dash/${path}`,
        bytes: content instanceof Uint8Array ? content : strToU8(JSON.stringify(content)),
      })),
    ),
  ).dashboardPackage;
/** Exported and opened again; the item of an unknown type is told about before the edit too. */
function again(edited: DashboardPackage) {
  const { dashboardPackage, warnings } = parse(readSimhubdash(writeSimhubdash(edited)));
  return {
    dashboardPackage,
    warnings: warnings.filter((warning) => !warning.includes('"Some.Holder, Plugin"')),
  };
}
const paths = (dashboardPackage: DashboardPackage) =>
  writeDashboardFolder(dashboardPackage)
    .map(({ path }) => path)
    .sort();

const start = open({
  'Dash.djson': djson([
    { Name: 'Main', Items: [widget('Dial.djson'), group(widget('DIAL.DJSON'))] },
    { Name: 'Two', Items: [unknown(widget('dial.djson')), widget('Other.djson')] },
  ]),
  'Dash.djson.metadata': { Title: 'Dash' },
  'Dial.djson': djson(
    [
      { Name: 'A', ScreenId: LAYER_ID, Items: [] },
      {
        Name: 'B',
        ScreenId: '0d5f6a0e-0000-4000-8000-000000000003',
        BackgroundLayerScreenId: LAYER_ID,
        ForegroundLayerScreenId: LAYER_ID,
        Items: [
          {
            $type: `${MODELS}.TextItem, SimHub.Plugins`,
            Name: 't',
            WidgetUniqueInstanceId: ITEM_GUID,
          },
        ],
      },
    ],
    {
      Id: '0d5f6a0e-0000-4000-8000-000000000004',
      Images: [{ Name: 'red', Extension: '.png' }],
      Variables: { DashboardVariables: [{ VariableName: 'Value' }] },
    },
  ),
  'Dial.djson.metadata': { Title: 'Dial' },
  'Dial.djson.ressources': zipSync({ 'red.png': PNG }),
  'Dial.djson.png': PNG,
  'Dial.djson.00.png': PNG,
  'Dial.djson.carclasses': { classes: [] },
  'Dialog.txt': PNG,
  'Other.djson': djson([{ Name: 'O', Items: [widget('Dial.djson')] }]),
});
const OWN = ['', '.00.png', '.carclasses', '.metadata', '.png', '.ressources'];
const ownPaths = (dashboardPackage: DashboardPackage, name: string) =>
  paths(dashboardPackage).filter((path) => path.startsWith(`${name}.djson`));

describe('a new widget', () => {
  const options = {
    name: 'Gauge',
    width: 300,
    height: 150,
    dashboardId: '11111111-1111-4111-8111-111111111111',
    screenId: '22222222-2222-4222-8222-222222222222',
  };

  it('has the size, imports without warnings and exports the same', () => {
    const added = addWidget(start, options);
    const { dashboardPackage, warnings } = again(added);
    expect(warnings).toEqual([]);
    expect(dashboardPackage.widgets.map(({ fileName }) => fileName)).toEqual(
      added.widgets.map(({ fileName }) => fileName),
    );
    const gauge = dashboardPackage.widgets.find(({ fileName }) => fileName === 'Gauge.djson');
    expect(gauge?.dashboard).toMatchObject({ BaseWidth: 300, BaseHeight: 150 });
    expect(gauge?.dashboard.Id).toBe(options.dashboardId);
    expect(gauge?.dashboard.Metadata).toMatchObject({ Width: 300, Height: 150 });
    expect(gauge?.dashboard.Metadata).not.toHaveProperty('Title');
    expect(withoutIds(dashboardPackage)).toEqual(withoutIds(added));
  });

  it('keeps every other file as it was', () => {
    const before = new Map(writeDashboardFolder(start).map(({ path, bytes }) => [path, bytes]));
    const after = writeDashboardFolder(addWidget(start, options));
    expect(after.filter(({ path }) => !before.has(path)).map(({ path }) => path)).toEqual([
      'Gauge.djson',
    ]);
    for (const { path, bytes } of after) {
      if (before.has(path)) expect(strFromU8(bytes)).toBe(strFromU8(before.get(path) ?? bytes));
    }
  });

  it('leaves a lone dashboard recognisable, whatever its folder is called', () => {
    const files = { 'Race.djson': djson([{ Name: 'Main', Items: [] }]) };
    const added = addWidget(open(files), options);
    const { dashboardPackage, warnings } = again(added);
    expect(warnings).toEqual([]);
    expect(dashboardPackage.main.fileName).toBe('Race.djson');
  });
});

describe('widgetNameProblem', () => {
  it('refuses the names Windows or the dashboard has, whatever the case', () => {
    const refused = ['', 'a?b', 'CON', 'x.', 'dash', 'DIAL', 'other', 'New.djson', 'x.DJSON.y'];
    for (const name of refused) expect(widgetNameProblem(start, name, null), name).not.toBeNull();
    for (const name of ['Dial 2', 'Dialog', 'é']) {
      expect(widgetNameProblem(start, name, null), name).toBeNull();
    }
  });

  it('refuses the folder’s name when the dashboard has another', () => {
    const race = open({
      'Race.djson': djson([]),
      'Race.djson.metadata': { Title: 'Race' },
      'Dial.djson': djson([]),
    });
    expect(race.main.fileName).toBe('Race.djson');
    expect(widgetNameProblem(race, 'dash', null)).toContain('folder');
  });

  it('refuses a name left-over files start with, but not for their own widget', () => {
    const left = deleteWidget(start, 'Other.djson');
    const withFiles = {
      ...left,
      otherFiles: [...left.otherFiles, { path: 'Gone.djson.png', bytes: PNG }],
    };
    expect(widgetNameProblem(withFiles, 'gone', null)).toContain('other files');
    expect(widgetNameProblem(start, 'DIAL', 'Dial.djson')).toBeNull();
    expect(widgetNameProblem(start, 'Other', 'Dial.djson')).toContain('already');
  });

  it('refuses a rename that would put the widget inside itself', () => {
    const files = open({
      'Dash.djson': djson([]),
      'Dash.djson.metadata': { Title: 'Dash' },
      'A.djson': djson([{ Items: [group(widget('B.djson'))] }]),
      'B.djson': djson([{ Items: [widget('missing.djson')] }]),
    });
    expect(widgetNameProblem(files, 'Missing', 'A.djson')).toContain('contain itself');
    expect(widgetNameProblem(files, 'Missing', 'B.djson')).toContain('contain itself');
    expect(widgetNameProblem(files, 'Else', 'A.djson')).toBeNull();
  });
});

describe('renaming a widget', () => {
  it('renames every file that belongs to it and every use, in any spelling', () => {
    const { dashboardPackage, byFormula } = renameWidget(start, 'Dial.djson', 'Rev counter');
    expect(byFormula).toEqual([]);
    expect(ownPaths(dashboardPackage, 'Rev counter')).toEqual(
      OWN.map((end) => `Rev counter.djson${end}`),
    );
    expect(ownPaths(dashboardPackage, 'Dial')).toEqual([]);
    expect(paths(dashboardPackage)).toContain('Dialog.txt');
    expect(countWidgetUses(dashboardPackage, 'Rev counter.djson')).toBe(4);
    expect(countWidgetUses(dashboardPackage, 'Dial.djson')).toBe(0);
    expect(countWidgetUses(dashboardPackage, 'Other.djson')).toBe(1);
  });

  it('exports and imports without warnings, as the same dashboard', () => {
    const { dashboardPackage } = renameWidget(start, 'Dial.djson', 'Zoom');
    const { dashboardPackage: reopened, warnings } = again(dashboardPackage);
    expect(warnings).toEqual([]);
    expect(withoutIds(reopened)).toEqual(withoutIds(dashboardPackage));
  });

  it('changes only the case', () => {
    const { dashboardPackage } = renameWidget(start, 'Dial.djson', 'DIAL');
    expect(ownPaths(dashboardPackage, 'DIAL')).toHaveLength(OWN.length);
    expect(JSON.stringify(dashboardPackage.main.dashboard)).not.toMatch(/dial\.djson/);
  });

  it('back again gives the same bytes, and leaves the untouched files the same objects', () => {
    const spelled = open({
      'Dash.djson': djson([{ Items: [widget('Dial.djson', { Extra: { b: 1, a: 2 } })] }]),
      'Dash.djson.metadata': { Title: 'Dash' },
      'Dial.djson': djson([]),
      'Other.djson': djson([]),
    });
    const there = renameWidget(spelled, 'Dial.djson', 'X').dashboardPackage;
    const back = renameWidget(there, 'X.djson', 'Dial').dashboardPackage;
    const text = (one: DashboardPackage) =>
      writeDashboardFolder(one).map(({ path, bytes }) => [path, strFromU8(bytes)]);
    expect(text(back)).toEqual(text(spelled));
    const other = (one: DashboardPackage) => one.widgets.find((f) => f.fileName === 'Other.djson');
    expect(other(there)).toBe(other(spelled));
  });

  it('lists the items whose widget a formula gives', () => {
    const Bindings = { FileName: { Mode: 2, Formula: { Expression: "'Dial.djson'" } } };
    const files = open({
      'Dash.djson': djson([
        { Name: 'Main', Items: [group(widget('Dial.djson', { Bindings })), widget('Dial.djson')] },
      ]),
      'Dash.djson.metadata': { Title: 'Dash' },
      'Dial.djson': djson([]),
      'Other.djson': djson([
        { Name: 'O', Items: [unknown(widget('x.djson', { Name: 'raw', Bindings }))] },
      ]),
    });
    const { dashboardPackage, byFormula } = renameWidget(files, 'Dial.djson', 'New');
    expect(byFormula).toHaveLength(2);
    expect(byFormula[0]).toBe('Dash.djson › Main › “g” › “w”');
    expect(byFormula[1]).toContain('“raw”');
    expect(widgetsByFormula(files)).toHaveLength(2);
    expect(countWidgetUses(dashboardPackage, 'New.djson')).toBe(2);
  });

  it('keeps the identities of the file, its screens, items and variables', () => {
    const { dashboardPackage } = renameWidget(start, 'Dial.djson', 'New');
    expect(identities(dashboardPackage, 'New.djson')).toEqual(identities(start, 'Dial.djson'));
  });

  it('gives items copied before it the new name', () => {
    const copied = start.main.dashboard.Screens?.[0]?.Items ?? [];
    const { dashboardPackage } = renameWidget(start, 'Dial.djson', 'New');
    const now = withCurrentNames(copied, start, dashboardPackage);
    expect(JSON.stringify(now)).not.toMatch(/dial/i);
    expect(now.map((item) => item[ITEM_ID])).toEqual(copied.map((item) => item[ITEM_ID]));
    expect(withCurrentNames(copied, start, start)).toBe(copied);
  });
});

describe('duplicating a widget', () => {
  const { dashboardPackage, fileName } = duplicateWidget(start, 'Dial.djson');

  it('copies every file that belongs to it, and no use', () => {
    expect(fileName).toBe('Dial 2.djson');
    expect(ownPaths(dashboardPackage, 'Dial 2')).toEqual(OWN.map((end) => `Dial 2.djson${end}`));
    expect(ownPaths(dashboardPackage, 'Dial')).toEqual(OWN.map((end) => `Dial.djson${end}`));
    expect(countWidgetUses(dashboardPackage, fileName)).toBe(0);
    const { dashboardPackage: reopened, warnings } = again(dashboardPackage);
    expect(warnings).toEqual([]);
    expect(withoutIds(reopened)).toEqual(withoutIds(dashboardPackage));
  });

  it('gives it its own SimHub ids, its layers still its own screens', () => {
    const copy = dashboardPackage.widgets.find((file) => file.fileName === fileName)?.dashboard;
    const original = start.widgets.find((file) => file.fileName === 'Dial.djson')?.dashboard;
    const guids = (value: unknown): string[] =>
      JSON.stringify(value).match(/[\da-f]{8}-[\da-f-]{27}/g) ?? [];
    expect(guids(copy)).toHaveLength(guids(original).length);
    expect(guids(copy).filter((id) => guids(original).includes(id))).toEqual([]);
    const layer = copy?.Screens?.[0]?.ScreenId;
    expect(copy?.Screens?.[1]).toMatchObject({
      BackgroundLayerScreenId: layer,
      ForegroundLayerScreenId: layer,
    });
  });

  it('gives everything in it another identity', () => {
    const before = identities(start, 'Dial.djson');
    const after = identities(dashboardPackage, fileName);
    expect(after).toHaveLength(before.length);
    expect(after.filter((id) => before.includes(id))).toEqual([]);
  });

  it('takes the next free number, skipping names items ask for', () => {
    const second = duplicateWidget(dashboardPackage, fileName);
    expect(second.fileName).toBe('Dial 3.djson');
    const asked = open({
      'Dash.djson': djson([{ Items: [widget('dial 2.djson')] }]),
      'Dash.djson.metadata': { Title: 'Dash' },
      'Dial.djson': djson([]),
    });
    expect(duplicateWidget(asked, 'Dial.djson').fileName).toBe('Dial 3.djson');
  });
});

describe('deleting a widget', () => {
  it('takes its files, and leaves the items naming it', () => {
    const after = deleteWidget(start, 'Dial.djson');
    expect(ownPaths(after, 'Dial')).toEqual([]);
    expect(paths(after)).toContain('Dialog.txt');
    expect(countWidgetUses(after, 'Dial.djson')).toBe(4);
    expect(after.main).toBe(start.main);
    const files = Object.keys(unzipSync(writeSimhubdash(after)));
    expect(files.filter((path) => path.includes('Dial.djson'))).toEqual([]);
  });
});

/** Every identity in the file, each with its kind. */
function identities({ widgets }: DashboardPackage, fileName: string): string[] {
  const found: string[] = [];
  const names = new Map<string | symbol, string>([
    [FILE_IDENTITY, 'file'],
    [ITEM_ID, 'item'],
    [SCREEN_IDENTITY, 'screen'],
    [VARIABLE_IDENTITY, 'variable'],
  ]);
  const walk = (value: unknown) => {
    if (typeof value !== 'object' || value === null || value instanceof Uint8Array) return;
    for (const key of Reflect.ownKeys(value)) {
      const kind = names.get(key);
      const child: unknown = Reflect.get(value, key);
      if (kind === undefined) walk(child);
      else found.push(`${kind} ${String(child)}`);
    }
  };
  walk(widgets.find((file) => file.fileName === fileName));
  expect(new Set(found.map((id) => id.split(' ')[0])).size).toBe(4);
  return found;
}

it('a new dashboard takes widgets too', () => {
  const ids = { dashboardId: LAYER_ID, screenId: ITEM_GUID };
  const made = newDashboard({ name: 'Mine', width: 800, height: 480, ...ids });
  const added = addWidget(made, { name: 'A', width: 10, height: 10, ...ids });
  expect(added.main).toBe(made.main);
  const items: readonly Item[] = added.widgets[0]?.dashboard.Screens?.[0]?.Items ?? [];
  expect(items).toEqual([]);
  expect(again(added).warnings).toEqual([]);
});
