import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { loadPickedFiles, type LoadResult } from './load-dashboard';

const json = (value: unknown) => strToU8(JSON.stringify(value));

const picked = (path: string, bytes: Uint8Array) => ({
  path,
  file: new File([new Uint8Array(bytes)], path.split('/').pop() ?? path),
});

const mainDjson = json({ Screens: [{ Name: 'Main' }] });

function expectOk(result: LoadResult) {
  if (!result.ok) throw new Error(`Expected success, got: ${result.error}`);
  return result;
}

describe('loadPickedFiles', () => {
  it('opens a single .simhubdash file as a package', async () => {
    const result = expectOk(
      await loadPickedFiles([picked('Dash.SimHubDash', zipSync({ 'Dash/Dash.djson': mainDjson }))]),
    );
    expect(result.dashboardPackage.folderName).toBe('Dash');
    expect(result.dashboardPackage.main.dashboard.Screens?.[0]?.Name).toBe('Main');
    expect(result.warnings).toEqual([]);
  });

  it('reports a .simhubdash that is not a package', async () => {
    expect(await loadPickedFiles([picked('Dash.simhubdash', strToU8('not a zip'))])).toEqual({
      ok: false,
      error: 'This file is not a valid .simhubdash package (it is not a zip file).',
    });
  });

  it('opens any other files as the files of a dashboard folder', async () => {
    const result = expectOk(
      await loadPickedFiles([
        picked('/Dash/Dash.djson', mainDjson),
        picked('/Dash/Widget.djson', json({ Screens: [{ Name: 'W' }] })),
      ]),
    );
    expect(result.dashboardPackage.folderName).toBe('Dash');
    expect(result.dashboardPackage.widgets.map((widget) => widget.fileName)).toEqual([
      'Widget.djson',
    ]);
  });

  it('returns the warnings of both reading and parsing the files', async () => {
    const djson = json({ Screens: [{ Name: 'Main', Items: [{ Name: 'untyped' }] }] });
    const result = expectOk(
      await loadPickedFiles([picked('Dash/Dash.djson', djson), picked('Dash/Dash.djson', djson)]),
    );
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings[0]).toContain('appears more than once');
    expect(result.warnings[1]).toContain('no item type');
  });

  it('reports a main dashboard that cannot be parsed', async () => {
    const result = await loadPickedFiles([picked('Dash/Dash.djson', strToU8('{'))]);
    expect(result.ok ? '' : result.error).toContain('Dash.djson');
  });

  it('reports a folder without a dashboard', async () => {
    const result = await loadPickedFiles([picked('Dash/readme.txt', strToU8(''))]);
    expect(result.ok ? '' : result.error).toContain('No dashboard found');
  });
});
