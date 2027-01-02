import { describe, expect, it } from 'vitest';
import { referenceEntries } from '../formula/function-reference';
import { standardInputs } from '../formula/standard-inputs';
import { dashReference } from './dash-reference';
import { isBindable } from './formula-target';
import { SETTINGS } from './setting-table';

function reference(...words: string[]) {
  const result = dashReference(words);
  if ('error' in result) throw new Error(result.error);
  return result;
}

describe('dash reference', () => {
  const { data, text } = reference();
  const lines = text.split('\n');

  it('lists every function with its arguments, operators, values and format codes', () => {
    expect(data.entries.map((entry) => entry.name)).toEqual(
      referenceEntries.map((entry) => entry.name),
    );
    for (const entry of referenceEntries) {
      const prefix = entry.form === 'call' ? `${entry.name}(` : entry.name;
      const line = lines.find((candidate) => candidate.startsWith(prefix));
      expect(line, prefix).toBeDefined();
      if (entry.form === 'call') {
        for (const arg of entry.arguments) expect(line).toContain(arg.name);
      }
    }
    expect(text).toContain('round(value, decimals)');
    expect(text).not.toContain('A value exactly halfway');
    expect(text).toContain('in(value, match, more...?)');
    expect(text).toContain('a = b [=, ==]');
  });

  it('lists every assumed input with its type and usable spelling', () => {
    expect(text).toContain('## Inputs (assumed)');
    expect(data.inputs.map((input) => input.fullName)).toEqual(
      standardInputs.map((input) => input.fullName),
    );
    for (const input of standardInputs) {
      const name = input.name.includes('.') ? input.fullName : input.name;
      expect(lines).toContain(`[${name}] ${input.type}`);
    }
  });

  it('groups the settings of each kind with the editor’s formula eligibility', () => {
    for (const kind of new Set(SETTINGS.flatMap((setting) => setting.kinds))) {
      const group = text.split(`### ${kind}\n`)[1]?.split('###')[0]?.trim();
      expect(group?.split('\n').map((line) => line.split(' ')[0])).toEqual(
        SETTINGS.filter((setting) => setting.kinds.includes(kind)).map(
          ({ key }) => `${key}${isBindable(kind, key) ? '*' : ''}`,
        ),
      );
    }
  });

  it('keeps search words and sources out of the result and uses one line per entry', () => {
    expect(JSON.stringify({ data, text })).not.toMatch(/searchWords|"source"|OpenDash/);
    expect(lines.filter((line) => !/^#{2,3} /.test(line))).toHaveLength(
      referenceEntries.length + standardInputs.length + data.settings.length,
    );
  });

  it('shows matching details for functions, inputs and settings', () => {
    expect(reference('round').text).toContain('number of decimals, 0 to 15');
    expect(reference('speed', 'kmh').text).toContain(
      'Speed (km/h) (DataCorePlugin.GameData.SpeedKmh)',
    );
    expect(reference('TextItem', 'FontWeight').text).toContain('SemiBold');
    expect(reference('FontSize').text).toContain('FontSize* number 1..');
  });

  it('suggests a similar setting for a typo and refuses an unknown query', () => {
    expect(dashReference(['FontSzie'])).toEqual({
      error: 'Unknown setting: FontSzie. Did you mean FontSize?',
    });
    expect(dashReference(['TextItem', 'FontSzie'])).toHaveProperty(
      'error',
      expect.stringContaining('FontSize'),
    );
    expect(dashReference(['zzzzzz'])).toHaveProperty('error');
  });
});
