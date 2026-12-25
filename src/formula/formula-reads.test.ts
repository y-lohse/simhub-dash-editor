import { describe, expect, it } from 'vitest';
import { formulaReads, variableRead, withReplacements } from './formula-reads';

describe('formulaReads', () => {
  it('finds variables read between brackets and by a written name', () => {
    const reads = formulaReads(
      "if([variable.A] > 1, prop('variable.b c'), prop([X] ? 'Variable.D' : 'Speed')) + [variablex]",
    );
    expect(reads?.variables.toSorted()).toEqual(['A', 'D', 'b c']);
    expect(reads?.computedNames).toEqual([]);
  });

  it('takes a text that looks like a read for a text', () => {
    expect(formulaReads("'[variable.A]'")?.variables).toEqual([]);
  });

  it('gives the start of each computed name', () => {
    expect(
      formulaReads("prop('variable.Row' + [N]) + prop([X])")?.computedNames.toSorted(),
    ).toEqual(['', 'variable.Row']);
  });

  it('gives null for a syntax error', () => {
    expect(formulaReads('1 +')).toBeNull();
  });

  it.each([
    ['repeatindex()', 'repeatindex()'],
    ['1+ RepeatIndex ( 1 ) *2', 'RepeatIndex ( 1 )'],
    ["getvalue( 'a)' ,\n 0 ) & 'x'", "getvalue( 'a)' ,\n 0 )"],
  ])('knows where the call in %s ends', (source, call) => {
    const [found] = formulaReads(source)?.calls ?? [];
    expect(source.slice(found?.start, found?.end)).toBe(call);
  });
});

it('replaces several parts and keeps every other character', () => {
  const source = 'f() +\t g ( )/f()';
  const calls = formulaReads(source)?.calls ?? [];
  expect(
    withReplacements(
      source,
      calls.map(({ start, end, name }) => ({ start, end, text: name === 'f' ? 'long' : 'x' })),
    ),
  ).toBe('long +\t x/long');
});

it('reads a variable whose name cannot stand between brackets', () => {
  expect(variableRead('Lap')).toBe('[variable.Lap]');
  expect(formulaReads(variableRead("a]'b"))?.variables).toEqual(["a]'b"]);
});
