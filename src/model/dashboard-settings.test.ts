import { strFromU8, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { DashboardPackage, JsonObject } from './dashboard';
import { readDashboardFolder } from './dashboard-files';
import { dashboardSetting, setDashboardSetting } from './dashboard-settings';
import { writeDashboardFolder } from './export-package';
import { parseDashboardFiles } from './parse-package';

const items = [
  {
    $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.RectangleItem, SimHub.Plugins',
    Left: 700,
    Width: 100,
  },
];
const djson = {
  Version: 2,
  BaseHeight: 480,
  Odd: { kept: [1] },
  BaseWidth: 800,
  Screens: [{ Name: 'Main', Items: items }],
  Metadata: { Title: 'Old', Unknown: 1, Width: 800, Height: 480 },
};
const sidecar = { Odd: 2, Title: 'Old', Author: null, Width: 800, Height: 480 };

function load(files: Record<string, JsonObject>): DashboardPackage {
  const read = readDashboardFolder(
    Object.entries(files).map(([path, json]) => ({
      path: `Dash/${path}`,
      bytes: strToU8(JSON.stringify(json)),
    })),
  );
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.dashboardPackage;
}

const dashboard = () =>
  load({
    'Dash.djson': djson,
    'Dash.djson.metadata': sidecar,
    'Widget.djson': { BaseWidth: 10, BaseHeight: 20, Screens: [] },
  });

/** The exported files, as compact JSON text so that key order counts. */
const exported = (dashboardPackage: DashboardPackage) =>
  Object.fromEntries(
    writeDashboardFolder(dashboardPackage).map(({ path, bytes }) => [
      path,
      JSON.stringify(JSON.parse(strFromU8(bytes))),
    ]),
  );

describe('setDashboardSetting', () => {
  it('writes a size in the three places and leaves the items alone', () => {
    const before = dashboard();
    const after = setDashboardSetting(before, 'Dash.djson', 'Width', 400);

    expect(exported(after)).toEqual({
      ...exported(before),
      'Dash.djson': JSON.stringify({
        ...djson,
        BaseWidth: 400,
        Metadata: { ...djson.Metadata, Width: 400 },
      }),
      'Dash.djson.metadata': JSON.stringify({ ...sidecar, Width: 400 }),
    });
    expect(after.main.dashboard.Screens).toBe(before.main.dashboard.Screens);
  });

  it('writes a height likewise', () => {
    const after = setDashboardSetting(dashboard(), 'Dash.djson', 'Height', 100);

    expect(after.main.dashboard.BaseHeight).toBe(100);
    expect(after.main.dashboard.Metadata?.Height).toBe(100);
    expect(after.main.metadata?.Height).toBe(100);
  });

  it('renames the title in both places and no file', () => {
    const after = setDashboardSetting(dashboard(), 'Dash.djson', 'Title', 'New: name');

    expect(after.folderName).toBe('Dash');
    expect(after.main.fileName).toBe('Dash.djson');
    expect(after.main.metadata?.Title).toBe('New: name');
    expect(after.main.dashboard.Metadata?.Title).toBe('New: name');
  });

  it('adds a missing author to both, and writes an emptied one as null', () => {
    const written = setDashboardSetting(dashboard(), 'Dash.djson', 'Author', 'Me');
    expect(written.main.metadata?.Author).toBe('Me');
    expect(written.main.dashboard.Metadata?.Author).toBe('Me');

    const emptied = setDashboardSetting(written, 'Dash.djson', 'Author', '');
    expect(emptied.main.metadata?.Author).toBeNull();
    expect(emptied.main.dashboard.Metadata?.Author).toBeNull();
    expect(dashboardSetting(emptied.main, 'Author')).toBe('');
  });

  it('writes the background to the .djson only', () => {
    const before = dashboard();
    const after = setDashboardSetting(before, 'Dash.djson', 'BackgroundColor', '#FF112233');

    expect(after.main.dashboard.BackgroundColor).toBe('#FF112233');
    expect(after.main.metadata).toBe(before.main.metadata);
  });

  it('gives the package itself when nothing changes', () => {
    const before = dashboard();

    expect(setDashboardSetting(before, 'Dash.djson', 'Title', 'Old')).toBe(before);
    expect(setDashboardSetting(before, 'Dash.djson', 'Description', '')).toBe(before);
    expect(setDashboardSetting(before, 'Dash.djson', 'Width', 800)).toBe(before);
    expect(setDashboardSetting(before, 'Widget.djson', 'Author', '')).toBe(before);
  });

  it('writes a widget file without a sidecar into its .djson only', () => {
    const before = dashboard();
    const after = setDashboardSetting(before, 'Widget.djson', 'Width', 30);
    const titled = setDashboardSetting(after, 'Widget.djson', 'Title', 'Tyre');

    expect(titled.main).toBe(before.main);
    expect(titled.widgets[0]?.metadata).toBeNull();
    expect(titled.widgets[0]?.dashboard.BaseWidth).toBe(30);
    expect(titled.widgets[0]?.dashboard.Metadata).toEqual({ Width: 30, Title: 'Tyre' });
  });
});
