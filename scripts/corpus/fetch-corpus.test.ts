import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type CorpusSource, isUpToDate, removeStaleEntries } from './fetch-corpus';

let dir = '';

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'corpus-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('removeStaleEntries', () => {
  it('removes the download folder and unlisted sources the script created', () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    mkdirSync(join(dir, '.download', 'partial'), { recursive: true });
    mkdirSync(join(dir, 'dropped-source', 'Dash'), { recursive: true });
    writeFileSync(join(dir, 'dropped-source', '.corpus-source.json'), '{}');
    mkdirSync(join(dir, 'listed-source'));
    writeFileSync(join(dir, 'listed-source', '.corpus-source.json'), '{}');

    removeStaleEntries(dir, ['listed-source']);

    expect(existsSync(join(dir, '.download'))).toBe(false);
    expect(existsSync(join(dir, 'dropped-source'))).toBe(false);
    expect(existsSync(join(dir, 'listed-source'))).toBe(true);
  });

  it('leaves local/ alone without a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mkdirSync(join(dir, 'local', 'Stock'), { recursive: true });

    removeStaleEntries(dir, []);

    expect(existsSync(join(dir, 'local', 'Stock'))).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it('leaves anything else it did not create alone with a warning, including a case variant of local/', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mkdirSync(join(dir, 'Local', 'Stock'), { recursive: true });
    mkdirSync(join(dir, 'my-dashes', 'X'), { recursive: true });
    writeFileSync(join(dir, 'notes.md'), '');

    removeStaleEntries(dir, []);

    expect(existsSync(join(dir, 'Local', 'Stock'))).toBe(true);
    expect(existsSync(join(dir, 'my-dashes', 'X'))).toBe(true);
    expect(existsSync(join(dir, 'notes.md'))).toBe(true);
    expect(warn.mock.calls.map(([message]) => String(message).split(':')[0]).sort()).toEqual([
      'Local',
      'my-dashes',
      'notes.md',
    ]);
  });
});

describe('isUpToDate', () => {
  const source: CorpusSource = {
    name: 'example',
    repository: 'https://example.com/example.git',
    commit: '0000000000000000000000000000000000000000',
    dashboards: { 'Dash One': 'one', 'Two.simhubdash': 'two.simhubdash' },
  };

  function writeTarget(stampedSource: CorpusSource): string {
    const target = join(dir, source.name);
    mkdirSync(join(target, 'Dash One'), { recursive: true });
    writeFileSync(join(target, 'Two.simhubdash'), '');
    writeFileSync(
      join(target, '.corpus-source.json'),
      JSON.stringify(stampedSource, null, 2) + '\n',
    );
    return target;
  }

  it('is true when the stamp matches and every listed dashboard exists', () => {
    expect(isUpToDate(writeTarget(source), source)).toBe(true);
  });

  it('is false when a listed dashboard is missing', () => {
    const target = writeTarget(source);
    rmSync(join(target, 'Dash One'), { recursive: true });

    expect(isUpToDate(target, source)).toBe(false);
  });

  it('is false when the pin changed', () => {
    const target = writeTarget({ ...source, commit: '1111111111111111111111111111111111111111' });

    expect(isUpToDate(target, source)).toBe(false);
  });

  it('is false when the folder does not exist or has no stamp', () => {
    expect(isUpToDate(join(dir, source.name), source)).toBe(false);
    mkdirSync(join(dir, source.name, 'Dash One'), { recursive: true });
    expect(isUpToDate(join(dir, source.name), source)).toBe(false);
  });
});
