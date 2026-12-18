import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { expect, it } from 'vitest';
import { parseFormula } from './parse-formula';

const root = new URL('../../fixtures/revision-endurance/', import.meta.url);
const folder = fileURLToPath(new URL('Revision Endurance/', root));
const decoder = new TextDecoder();

function checkExpressions(value: unknown, path: string): number {
  if (value === null || typeof value !== 'object') return 0;

  let count = 0;
  for (const [key, child] of Object.entries(value)) {
    const childPath = `${path}/${key}`;
    if (key === 'Expression' && typeof child === 'string' && child.trim() !== '') {
      const result = parseFormula(child);
      expect('error' in result ? result.error : null, `${childPath}: ${child}`).toBeNull();
      count++;
    } else {
      count += checkExpressions(child, childPath);
    }
  }
  return count;
}

it('parses every saved Revision Endurance formula, including widget and backup files', () => {
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((name) =>
    name.endsWith('.djson'),
  );
  const archive = unzipSync(readFileSync(new URL('Revision Endurance.simhubdash', root)));
  const entries = Object.entries(archive).filter(([name]) => name.endsWith('.djson'));

  expect(files).toHaveLength(10);
  expect(entries).toHaveLength(5);
  expect(
    files.reduce((count, name) => {
      const contents: unknown = JSON.parse(decoder.decode(readFileSync(join(folder, name))));
      return count + checkExpressions(contents, name);
    }, 0),
  ).toBe(459);
  expect(
    entries.reduce((count, [name, bytes]) => {
      const contents: unknown = JSON.parse(decoder.decode(bytes));
      return count + checkExpressions(contents, name);
    }, 0),
  ).toBe(94);
});
