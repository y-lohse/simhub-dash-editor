import { describe, expect, it } from 'vitest';
import { referenceItems } from './reference-items';
import { expectedArgument, suggester } from './suggestions';

const items = referenceItems([{ VariableName: 'Doubled' }]);
const suggest = suggester(items);
const nothing: ReadonlySet<string> = new Set();

/** `|` marks the cursor. */
function at(marked: string, used = nothing, explicit = false) {
  const source = marked.replace('|', '');
  return suggest(source, marked.indexOf('|'), explicit, used);
}

const labels = (marked: string, used = nothing) =>
  at(marked, used)?.options.map((option) => option.label) ?? [];

/** The text after accepting `label`, with the cursor as `|`; placeholders as written. */
function accept(marked: string, label: string): string {
  const source = marked.replace('|', '');
  const option = at(marked)?.options.find((one) => one.label === label);
  if (option === undefined) throw new Error(`No suggestion ${label}`);
  const { insertion, from, to, cursor } = option;
  const written =
    insertion.kind === 'snippet'
      ? insertion.text
          .replace('${0}', '')
          .replace('${1:', '|${1:')
          .replace(/\$\{\d:([^}]*)\}/g, '$1')
      : insertion.text;
  const result = source.slice(0, from) + written + source.slice(to);
  if (insertion.kind === 'snippet') return result;
  const caret = from + (cursor ?? written.length);
  return `${result.slice(0, caret)}|${result.slice(caret)}`;
}

describe('suggester', () => {
  it('suggests inputs and variables after a bracket, the dashboard’s own first', () => {
    const all = labels('[|');
    expect(all[0]).toBe('variable.Doubled');
    expect(all).toContain('SpeedKmh');
    expect(all).not.toContain('abs');
    const used = new Set(['DataCorePlugin.GameData.Gear']);
    expect(labels('[|', used).slice(0, 2)).toEqual(['Gear', 'variable.Doubled']);
  });

  it('keeps the search’s order after the used inputs, with its tolerance', () => {
    expect(labels('[speedkmh|')[0]).toBe('SpeedKmh');
    expect(labels('[spedkmh|')).toContain('SpeedKmh');
    expect(labels('[SPÉEDKMH|')[0]).toBe('SpeedKmh');
    const used = new Set(['DataCorePlugin.GameData.FilteredSpeedKmh']);
    expect(labels('[speedkmh|', used).slice(0, 2)).toEqual(['FilteredSpeedKmh', 'SpeedKmh']);
  });

  it('suggests functions, if, true and false for letters, each explained', () => {
    expect(labels('ab|')[0]).toBe('abs');
    expect(labels('i|')).toContain('if');
    expect(labels('tr|')).toContain('true');
    expect(labels('fals|')[0]).toBe('false');
    expect(labels('ab|').filter((label) => label.startsWith('['))).toEqual([]);
    expect(at('ab|')?.options[0]?.detail).toMatch(/\S/);
  });

  it('leaves Enter and Tab alone after a word that is complete', () => {
    expect(at('true|')).toBeNull();
    expect(at('1 = 1 and|')).toBeNull();
    expect(at('true|', nothing, true)).not.toBeNull();
  });

  it('suggests nothing in a text or a number', () => {
    expect(at("'ab|")).toBeNull();
    expect(at("'[|'", nothing, true)).toBeNull();
    expect(at('12|', nothing, true)).toBeNull();
  });

  it.each([
    ['[Spe|', 'SpeedKmh', '[SpeedKmh]|'],
    ['[spe|]', 'SpeedKmh', '[SpeedKmh]|'],
    ['[Spe|edKmh]', 'SpeedMph', '[SpeedMph]|'],
    ['[Spe|edKmh + 1', 'SpeedKmh', '[SpeedKmh]| + 1'],
    ['if([Spe|, [Gear], 0)', 'SpeedKmh', 'if([SpeedKmh]|, [Gear], 0)'],
    ['[Spe| + 1', 'SpeedKmh', '[SpeedKmh]| + 1'],
    ['[variable.Dou|', 'variable.Doubled', '[variable.Doubled]|'],
    ['[DataCorePlugin.GameData.SpeedK|', 'DataCorePlugin.GameData.SpeedKmh', undefined],
    ['ab|', 'abs', 'abs(|value)'],
    ['ab|s(1)', 'abs', 'abs(|1)'],
    ['ab| (1)', 'abs', 'abs (|1)'],
    ['1 + ab|)', 'abs', '1 + abs(|value))'],
    ['tr|', 'true', 'true|'],
    ['TRU| and x', 'true', 'true| and x'],
    ['ab|[Gear]', 'abs', 'abs(|value)[Gear]'],
  ])('accepting in %j writes %s', (marked, label, expected) => {
    expect(accept(marked, label)).toBe(expected ?? `[${label}]|`);
  });

  it('leaves optional arguments out, as the Reference tab does', () => {
    expect(accept('isnul|', 'isnull')).toBe('isnull(|value)');
  });

  it('lists every function when asked for with nothing typed', () => {
    const all = at('abs(|', nothing, true)?.options.map((option) => option.label) ?? [];
    expect(all).toEqual(expect.arrayContaining(['abs', 'if', 'true', 'false']));
  });
});

describe('expectedArgument', () => {
  const name = (call: string, position: number) =>
    expectedArgument(items, call, position)?.argument?.name ?? null;

  it('names what a position takes', () => {
    expect([name('if', 0), name('IF', 2), name('if', 3)]).toEqual(['condition', 'whenFalse', null]);
  });

  it('repeats a last argument that can be repeated', () => {
    expect(name('in', 7)).toBe('more');
  });

  it('knows no unknown function', () => {
    expect(expectedArgument(items, 'nope', 0)).toBeNull();
  });
});
