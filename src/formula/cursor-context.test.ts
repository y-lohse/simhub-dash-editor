import { describe, expect, it } from 'vitest';
import { completionContext, enclosingCall } from './cursor-context';

/** `|` marks the cursor. */
function at(marked: string): [string, number] {
  return [marked.replace('|', ''), marked.indexOf('|')];
}

const context = (marked: string, explicit = false) => completionContext(...at(marked), explicit);
const call = (marked: string) => {
  const found = enclosingCall(...at(marked));
  return found && `${found.name}:${String(found.argument)}`;
};

describe('completionContext', () => {
  it.each([
    ['[Spe|', 'input', 'Spe'],
    ['[|', 'input', ''],
    ['[Spe|edKmh]', 'input', 'Spe'],
    ['[flag yel|', 'input', 'flag yel'],
    ['[variable.Gap (ahead|)]', 'input', 'variable.Gap (ahead'],
    ['if([Fla|, 1, 0)', 'input', 'Fla'],
    ['if([Fla|, [Gear], 0)', 'input', 'Fla'],
    ['round(abs([Spe|) + 1', 'input', 'Spe'],
    ['ro|', 'name', 'ro'],
    ['round(ab|', 'name', 'ab'],
    ["'a' + trunc|([x])", 'name', 'trunc'],
    ["if([a] = 'b', tr|", 'name', 'tr'],
    ["'open\n + ab|", 'name', 'ab'],
    ['bést|', 'name', 'bést'],
  ])('reads %j', (marked, kind, typed) => {
    expect(context(marked)).toMatchObject({ kind, typed });
  });

  it.each([
    "'ab|'",
    "'[Spe|'",
    "'unclosed ab|",
    "'it\\'s ab|'",
    '"ab|"',
    '12|',
    '1.5|',
    '1e|',
    '2abs|',
    '#12/31/2026 1|',
    '[Gear]|',
    "'text'|",
    'abs(|',
    'abs(1) |',
    '|',
  ])('finds nothing being written in %j', (marked) => {
    expect(context(marked)).toBeNull();
  });

  it('gives an empty name where asked for, but not in a text or a number', () => {
    expect(context('abs(|', true)).toMatchObject({ kind: 'name', typed: '', from: 4 });
    expect(context('|abs', true)).toMatchObject({ from: 0, end: 3 });
    expect(context("'a|'", true)).toBeNull();
    expect(context('1.|', true)).toBeNull();
    expect(context('10|', true)).toBeNull();
  });

  it('tells a closed name from one still being typed', () => {
    expect(context('[Sp|]')).toMatchObject({ from: 0, end: 4, closed: true });
    expect(context('[Sp| + [Gear]')).toMatchObject({ from: 0, end: 4, closed: false });
    expect(context("[Sp|, 'a]'")).toMatchObject({ end: 3, closed: false });
  });
});

describe('enclosingCall', () => {
  it.each([
    ['if(|', 'if:0'],
    ['if(a|, b, c)', 'if:0'],
    ['if(a, b, |c)', 'if:2'],
    ['if(a, b, c, |', 'if:3'],
    ['if(round(|1, 2), 3, 4)', 'round:0'],
    ['if(round(1, |2), 3, 4)', 'round:1'],
    ['if(round(1, 2), |3, 4)', 'if:1'],
    ["format('a,b)', |", 'format:1'],
    ["format('a,|b')", 'format:0'],
    ['max([a,(b], |', 'max:1'],
    ['max((1 + 2) * (|3, 4), 5)', 'max:0'],
    ['max(1, (2|))', 'max:1'],
    ['if([Fla|, 1, 0)', 'if:0'],
    ['if(not (|', 'if:0'],
    ['abs |(', null],
    ['abs|(1)', null],
    ['abs(1)|', null],
    ['(1, |2)', null],
    ["'abs(|'", null],
  ])('reads %j', (marked, expected) => {
    expect(call(marked)).toBe(expected);
  });
});
