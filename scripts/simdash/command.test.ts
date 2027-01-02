import {
  linkSync,
  writeFileSync,
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { simdashRender } from '../render/simdash-render';
import { readInput } from '../render/read-input';
import { command } from './command';

vi.mock('../render/simdash-render', () => ({
  simdashRender: vi.fn(() =>
    Promise.resolve({
      ok: true,
      inputs: ['DataCorePlugin.GameData.Rpsm'],
      folderName: 'Dash',
      loadWarnings: [],
      screens: [{ index: 0, name: '../Race', pngBase64: 'UE5H', problems: [], warnings: [] }],
    }),
  ),
}));

it.each(['fixtures/revision-endurance/Revision Endurance', 'fixtures/to-confirm.simhubdash'])(
  'leaves every byte in %s alone across all commands',
  async (fixture) => {
    const dir = mkdtempSync(join(tmpdir(), 'simdash test '));
    try {
      const input = join(
        dir,
        fixture.endsWith('.simhubdash') ? 'My Dash.simhubdash' : 'Revision Endurance',
      );
      cpSync(fixture, input, { recursive: true });
      const original = readInput(input);
      const output = join(dir, 'Test pictures');
      for (const args of [
        ['show', input, '--json'],
        ['reference'],
        ['try', input, '[Fuel]', '--set', 'Fuel=3'],
        ['check', input],
        ['render', input, '--game-state', 'inPits', '--set', 'Fuel=3', '--out', output],
      ]) {
        const result = await command(args);
        expect(result).not.toHaveProperty('error');
        expect(readInput(input), args[0]).toEqual(original);
      }
      expect(vi.mocked(simdashRender).mock.lastCall?.[0].live).toMatchObject({
        gameState: 'inPits',
        setValues: { 'DataCorePlugin.GameData.Fuel': { type: 'number', value: 3 } },
      });
      expect(readFileSync(join(output, '00 .._Race.png'), 'utf8')).toBe('PNG');
      if (!input.endsWith('.simhubdash')) {
        const alias = join(dir, 'alias');
        symlinkSync(input, alias, 'junction');
        for (const path of [input, join(alias, 'subdir')])
          expect(await command(['render', input, '--out', path])).toHaveProperty(
            'error',
            expect.stringContaining('outside'),
          );
        expect(readInput(input)).toEqual(original);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

it.each(['show', 'reference', 'try', 'check', 'render'])(
  'gives a %s example without opening files',
  async (name) => {
    expect(await command([name, '--help'])).toHaveProperty(
      'text',
      expect.stringContaining(`Example: simdash ${name}`),
    );
  },
);

it('refuses misplaced or invalid options before launching a browser', async () => {
  const path = 'fixtures/to-confirm.simhubdash';
  expect(await command(['show', path, '--live'])).toHaveProperty('error');
  expect(await command(['render', path, '--game-state', 'garage'])).toHaveProperty(
    'error',
    expect.stringContaining('inPits'),
  );
  expect(await command(['render', path, '--set', 'Fuel=1,2'])).toHaveProperty(
    'error',
    expect.stringContaining('one value'),
  );
});

it('advertises simdash as the installed command and in help', async () => {
  expect(readFileSync('package.json', 'utf8')).toContain('"simdash": ".simdash-build/simdash.js"');
  expect(await command(['--help'])).toHaveProperty(
    'text',
    expect.stringContaining('Usage: simdash '),
  );
});

it('replaces an existing PNG without changing a file linked to it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pictures '));
  try {
    const source = join(dir, 'dashboard.simhubdash');
    cpSync('fixtures/to-confirm.simhubdash', source);
    const path = join(dir, '00 .._Race.png');
    linkSync(source, path);
    const args = ['render', source, '--out', dir];
    await command(args);
    expect(readFileSync(source)).toEqual(readFileSync('fixtures/to-confirm.simhubdash'));
    writeFileSync(path, 'previous');
    await command(args);
    expect(readFileSync(path, 'utf8')).toBe('PNG');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('supplies the editor cars for live rendering', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'field '));
  try {
    const rendered = await command([
      'render',
      'fixtures/to-confirm.simhubdash',
      '--set',
      'Fuel=3',
      '--out',
      dir,
    ]);
    expect(rendered.warnings?.join('\n')).not.toMatch(/Rpsm/);
    expect(rendered.warnings?.join('\n')).toMatch(/Fuel.*not read/);
    expect(vi.mocked(simdashRender).mock.lastCall?.[0].live?.field[0]?.name).toBe('Maya Reed');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('warns without rejecting plugin inputs, typos and unused settings', async () => {
  const result = await command([
    'try',
    'fixtures/to-confirm.simhubdash',
    '[Plugin.Revs]+[Rpsm]',
    '--set',
    'Plugin.Revs=2',
    '--set',
    'Rpsm=5',
    '--set',
    'Fuel=3',
  ]);
  expect(result).toHaveProperty('text', '7');
  if ('error' in result) throw new Error(result.error);
  const messages = result.warnings?.join('\n');
  expect(messages).toMatch(/Rpsm.*Rpms/);
  expect(messages).toContain('Plugin.Revs');
  expect(messages).toMatch(/--set .*Fuel.*not read/);
  expect(messages).not.toMatch(/Plugin.Revs.*not read/);
});

it('keeps the unknown inputs of the dashboard itself out of a trial', async () => {
  const source = 'fixtures/revision-endurance/Revision Endurance';
  expect((await command(['check', source])).warnings ?? []).toEqual([]);
  const tried = await command(['try', source, '[Rpms]/1000', '--set', 'Rpms=4000']);
  expect(tried).toMatchObject({ text: '4', warnings: [] });
});
