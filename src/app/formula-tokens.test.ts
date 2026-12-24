import { describe, expect, it } from 'vitest';
import { formulaInputs } from './formula-inputs';
import { formulaTokens, matchingParentheses, type TokenKind } from './formula-tokens';

const kinds = (source: string): [string, TokenKind][] =>
  formulaTokens(source).map(({ from, to, kind }) => [source.slice(from, to), kind]);

describe('formulaTokens', () => {
  it.each<[string, [string, TokenKind][]]>([
    [
      "if([Flag_Yellow], '#D2CD2E', 'x')",
      [
        ['if', 'function'],
        ['(', 'punctuation'],
        ['[Flag_Yellow]', 'input'],
        [',', 'punctuation'],
        ["'#D2CD2E'", 'text'],
        [',', 'punctuation'],
        ["'x'", 'text'],
        [')', 'punctuation'],
      ],
    ],
    [
      'round (SpeedKmh * 3.6, 0) >= 10 and not TRUE',
      [
        ['round', 'function'],
        ['(', 'punctuation'],
        ['SpeedKmh', 'input'],
        ['*', 'operator'],
        ['3.6', 'number'],
        [',', 'punctuation'],
        ['0', 'number'],
        [')', 'punctuation'],
        ['>=', 'operator'],
        ['10', 'number'],
        ['and', 'keyword'],
        ['not', 'keyword'],
        ['TRUE', 'boolean'],
      ],
    ],
    [
      "\r\n\t[a b] ? #2026-01-01# : 'it\\'s (no) [x]'",
      [
        ['[a b]', 'input'],
        ['?', 'operator'],
        ['#2026-01-01#', 'date'],
        [':', 'operator'],
        ["'it\\'s (no) [x]'", 'text'],
      ],
    ],
  ])('names the tokens of %j', (source, expected) => {
    expect(kinds(source)).toEqual(expected);
  });

  it('stops where the lexer cannot read on', () => {
    expect(kinds("1 + 'open")).toEqual([
      ['1', 'number'],
      ['+', 'operator'],
    ]);
    expect(kinds('a $ b')).toEqual([['a', 'input']]);
  });
});

describe('matchingParentheses', () => {
  const source = "f(g(1), ')')";

  it('pairs the parenthesis at the cursor, inner and outer', () => {
    expect(matchingParentheses(source, 2)).toEqual([1, 11]);
    expect(matchingParentheses(source, 12)).toEqual([1, 11]);
    expect(matchingParentheses(source, 6)).toEqual([3, 5]);
    expect(matchingParentheses(source, 3)).toEqual([3, 5]);
  });

  it('ignores a parenthesis in a text, and one without a partner', () => {
    expect(matchingParentheses(source, 9)).toBeNull();
    expect(matchingParentheses('(1', 1)).toBeNull();
    expect(matchingParentheses('1)', 2)).toBeNull();
  });
});

describe('formulaInputs', () => {
  const names = (source: string) => formulaInputs(source).map(({ name }) => name);

  it('lists each input once, and neither functions nor dashboard variables', () => {
    expect(
      names("if([Flag_Yellow], SpeedKmh, [SpeedKmh]) + [variable.x] + prop('Rpms') + len('Gear')"),
    ).toEqual([
      'DataCorePlugin.GameData.Flag_Yellow',
      'DataCorePlugin.GameData.SpeedKmh',
      'DataCorePlugin.GameData.Rpms',
    ]);
  });

  it('keeps listing them while the formula is incomplete', () => {
    expect(names('round([SpeedKmh] +')).toEqual(['DataCorePlugin.GameData.SpeedKmh']);
    expect(formulaInputs('[Flag_Yellow]')[0]?.type).toBe('integer');
    expect(formulaInputs('[Some.Plugin.Value]')[0]?.type).toBe('unknown');
  });
});
