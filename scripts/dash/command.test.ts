import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { dashRender } from '../render/dash-render';
import { readInput } from '../render/read-input';
import { command } from './command';

vi.mock('../render/dash-render', () => ({
  dashRender: vi.fn(() =>
    Promise.resolve({
      ok: true,
      folderName: 'Dash',
      loadWarnings: [],
      screens: [{ index: 0, name: '../Race', pngBase64: 'UE5H', problems: [], warnings: [] }],
    }),
  ),
}));

it.each(['fixtures/revision-endurance/Revision Endurance', 'fixtures/to-confirm.simhubdash'])(
  'leaves every byte in %s alone across all commands',
  async (fixture) => {
    const dir = mkdtempSync(join(tmpdir(), 'dash test '));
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
      expect(vi.mocked(dashRender).mock.lastCall?.[0].live).toMatchObject({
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
      expect.stringContaining(`Example: dash ${name}`),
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
