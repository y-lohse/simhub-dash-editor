import { describe, expect, it } from 'vitest';
import { parseFormula, type FormulaNode } from './parse-formula';

function parse(source: string): FormulaNode {
  const result = parseFormula(source);
  if ('error' in result)
    throw new Error(`${source}: ${result.error.message} at ${String(result.error.position)}`);
  return result.tree;
}

function shape(node: FormulaNode): unknown {
  switch (node.kind) {
    case 'binary':
      return [node.operator, shape(node.left), shape(node.right)];
    case 'unary':
      return [node.operator, shape(node.operand)];
    case 'conditional':
      return ['?:', shape(node.condition), shape(node.whenTrue), shape(node.whenFalse)];
    case 'parameter':
      return node.name;
    case 'integer':
      return node.text;
    default:
      return node;
  }
}

const structure = (source: string) => shape(parse(source));

describe('literals and identifiers', () => {
  it.each(['0', '007', '2147483648', '9223372036854775807'])(
    'preserves integer %s exactly',
    (text) => {
      expect(parse(text)).toEqual({ kind: 'integer', text, position: 0 });
    },
  );

  it.each(['7.0', '0.2', '.2', '.1e-2', '1.22e1', '1e2', '1E+2', '1e-2'])(
    'preserves decimal %s exactly',
    (text) => {
      expect(parse(text)).toEqual({ kind: 'decimal', text, position: 0 });
    },
  );

  it.each([
    ['TrUe', true],
    ['FaLsE', false],
  ])('recognizes %s as a boolean', (source, value) => {
    expect(parse(source)).toEqual({ kind: 'boolean', value, position: 0 });
  });

  it('keeps date contents for culture-aware conversion later', () => {
    expect(parse('#2008/01/31 12:34:56#')).toEqual({
      kind: 'date',
      text: '2008/01/31 12:34:56',
      position: 0,
    });
  });

  it.each([
    ["''", ''],
    ["'café 🚗'", 'café 🚗'],
    [String.raw`'a\\b'`, 'a\\b'],
    [String.raw`'a\'b'`, "a'b"],
    [String.raw`'a\nb'`, 'a\nb'],
    [String.raw`'a\rb'`, 'a\rb'],
    [String.raw`'a\tb'`, 'a\tb'],
    [String.raw`'a\u20aCb'`, 'a€b'],
    [String.raw`'\uD83D\uDE97'`, '��'],
    [String.raw`'\\n\u005Cn'`, '\\n\\n'],
  ])('decodes %s without reinterpreting escaped output', (source, value) => {
    expect(parse(source)).toEqual({ kind: 'string', value, position: 0 });
  });

  it.each([
    ['[Name]', 'Name'],
    ['[Plugin.Name]', 'Plugin.Name'],
    ['[variable.Name]', 'variable.Name'],
    ['[ @Plugin.[Name\t\n🚗 ]', ' @Plugin.[Name\t\n🚗 '],
    ['[true]', 'true'],
    ['[]', ''],
    ['_Name2', '_Name2'],
    ['orElse', 'orElse'],
    ['true1', 'true1'],
    ['e2', 'e2'],
    ['null', 'null'],
  ])('preserves the parameter %s', (source, name) => {
    expect(parse(source)).toEqual({ kind: 'parameter', name, position: 0 });
  });

  it('handles a zero-argument call and bracketed function names', () => {
    expect(parse('MiXeD ( )')).toEqual({
      kind: 'call',
      name: 'MiXeD',
      args: [],
      argumentRanges: [],
      position: 0,
    });
    expect(parse('[A function]()')).toEqual({
      kind: 'call',
      name: 'A function',
      args: [],
      argumentRanges: [],
      position: 0,
    });
  });

  it('preserves trimmed UTF-16 argument ranges across nested calls and quoted commas', () => {
    expect(parse("\tOuter(\u0085 '🚗,x' \t,\r\n Inner( (1.0)\u0085), -a + b ? c : d  )")).toEqual({
      kind: 'call',
      name: 'Outer',
      position: 1,
      argumentRanges: [
        { start: 9, end: 15 },
        { start: 21, end: 35 },
        { start: 37, end: 51 },
      ],
      args: [
        { kind: 'string', value: '🚗,x', position: 9 },
        {
          kind: 'call',
          name: 'Inner',
          position: 21,
          args: [{ kind: 'decimal', text: '1.0', position: 29 }],
          argumentRanges: [{ start: 28, end: 33 }],
        },
        {
          kind: 'conditional',
          position: 37,
          condition: {
            kind: 'binary',
            operator: '+',
            position: 37,
            left: {
              kind: 'unary',
              operator: '-',
              position: 37,
              operand: { kind: 'parameter', name: 'a', position: 38 },
            },
            right: { kind: 'parameter', name: 'b', position: 42 },
          },
          whenTrue: { kind: 'parameter', name: 'c', position: 46 },
          whenFalse: { kind: 'parameter', name: 'd', position: 50 },
        },
      ],
    });
  });

  it('skips whitespace between tokens but does not trim names or strings', () => {
    expect(structure('\f\t\r\n\u00a0[e ] \u2003+\u0085\u000b 2')).toEqual(['+', 'e ', '2']);
    expect(structure('e +2')).toEqual(['+', 'e', '2']);
  });
});

describe('operators', () => {
  it.each([
    ['or', 'or'],
    ['||', 'or'],
    ['oR', 'or'],
    ['and', 'and'],
    ['&&', 'and'],
    ['AnD', 'and'],
    ['|', '|'],
    ['^', '^'],
    ['&', '&'],
    ['=', '='],
    ['==', '='],
    ['!=', '!='],
    ['<>', '!='],
    ['<', '<'],
    ['<=', '<='],
    ['>', '>'],
    ['>=', '>='],
    ['<<', '<<'],
    ['>>', '>>'],
    ['+', '+'],
    ['-', '-'],
    ['*', '*'],
    ['/', '/'],
    ['%', '%'],
  ])('recognizes binary %s', (spelling, operator) => {
    expect(structure(`a ${spelling} b`)).toEqual([operator, 'a', 'b']);
  });

  it.each([
    ['!', '!'],
    ['NoT', '!'],
    ['-', '-'],
    ['~', '~'],
  ])('recognizes unary %s', (spelling, operator) => {
    expect(structure(`${spelling} (a + b)`)).toEqual([operator, ['+', 'a', 'b']]);
    expect(structure(`${spelling} a * b`)).toEqual(['*', [operator, 'a'], 'b']);
    expect(structure(`a * ${spelling} b`)).toEqual(['*', 'a', [operator, 'b']]);
  });

  it.each([
    ['or', 'and'],
    ['and', '|'],
    ['|', '^'],
    ['^', '&'],
    ['&', '='],
    ['=', '<'],
    ['<', '<<'],
    ['<<', '+'],
    ['+', '*'],
  ])('binds %s less tightly than %s on either side', (looser, tighter) => {
    expect(structure(`a ${looser} b ${tighter} c`)).toEqual([looser, 'a', [tighter, 'b', 'c']]);
    expect(structure(`a ${tighter} b ${looser} c`)).toEqual([looser, [tighter, 'a', 'b'], 'c']);
  });

  it('binds ternary below or in the condition and both branches', () => {
    expect(structure('a or b ? c or d : f or g')).toEqual([
      '?:',
      ['or', 'a', 'b'],
      ['or', 'c', 'd'],
      ['or', 'f', 'g'],
    ]);
  });

  it('allows nesting conditionals only through a primary expression', () => {
    expect(structure('a ? b : (c ? d : f)')).toEqual(['?:', 'a', 'b', ['?:', 'c', 'd', 'f']]);
    expect(structure('(a ? b : c) ? (d ? f : g) : h')).toEqual([
      '?:',
      ['?:', 'a', 'b', 'c'],
      ['?:', 'd', 'f', 'g'],
      'h',
    ]);
    expect(structure('!(!a)')).toEqual(['!', ['!', 'a']]);
    expect(structure('(a + b) * c')).toEqual(['*', ['+', 'a', 'b'], 'c']);
    expect(parse('-F(a)')).toMatchObject({
      kind: 'unary',
      operator: '-',
      operand: { kind: 'call', name: 'F' },
    });
  });

  it.each([
    ['a and b && c', 'and', 'and', 'a', 'b', 'c'],
    ['a ^ b ^ c', '^', '^', 'a', 'b', 'c'],
    ['a & b & c', '&', '&', 'a', 'b', 'c'],
    ['a = b != c', '=', '!=', 'a', 'b', 'c'],
    ['a < b >= c', '<', '>=', 'a', 'b', 'c'],
    ['2 << 1 << 1', '<<', '<<', '2', '1', '1'],
    ['1 - 2 - 3', '-', '-', '1', '2', '3'],
    ['a / b % c', '/', '%', 'a', 'b', 'c'],
  ])('groups %s left-to-right', (source, first, second, a, b, c) => {
    expect(structure(source)).toEqual([second, [first, a, b], c]);
  });

  it.each([
    ['a or b || c', 'or'],
    ['a | b | c', '|'],
  ])('groups %s right-to-left', (source, operator) => {
    expect(structure(source)).toEqual([operator, 'a', [operator, 'b', 'c']]);
  });
});

describe('errors', () => {
  it.each([
    ["1 + 'hello", 4, 'Unclosed string'],
    [" 'abc\\", 1, 'Unclosed string'],
    ['\t1 + [Name', 5, 'Unclosed bracketed name'],
    ['1 + #2008/01/31', 4, 'Unclosed date'],
    ['1 + (2', 4, 'Unclosed parenthesis'],
    [' F(1', 2, 'Unclosed parenthesis'],
    ['1 +', 3, 'Expected an operand'],
    ['F(1, )', 5, 'Expected an operand'],
    ['F(-)', 3, 'Expected an operand'],
    ['a ? b :', 7, 'Expected an operand'],
    ['a ? b', 5, 'Expected ":"'],
    ['1 + @', 4, 'Unexpected character'],
    ["'🚗' @", 5, 'Unexpected character'],
    ['1  2', 3, 'after expression'],
    ['1)', 1, 'after expression'],
    ['1.', 1, 'Unexpected character'],
    ['+1', 0, 'Expected an operand'],
    ['!!a', 1, 'Expected an operand'],
    ['a ? b : c ? d : f', 10, 'Parenthesize'],
    ['a ? b ? c : d : f', 6, 'Parenthesize'],
    [String.raw`1 + 'a\q'`, 6, 'Unknown string escape'],
    [String.raw`1 + 'a\u12x4'`, 6, 'Expected four hexadecimal digits'],
    ["1 + 'a\nb'", 6, 'Unescaped control character'],
    ['e+2', 0, 'signed exponent'],
    [' \t', 2, 'Expected an operand'],
  ])('reports %j at offset %i', (source, position, message) => {
    const result = parseFormula(source);
    if (!('error' in result)) throw new Error(`Expected a parse error for ${source}`);
    expect(result.error.position).toBe(position);
    expect(result.error.message).toContain(message);
  });

  it('parses deeply nested groups and reports the innermost unmatched opener without throwing', () => {
    const depth = 20_000;
    const opens = '('.repeat(depth);
    expect(parse(`${opens}1${')'.repeat(depth)}`)).toEqual({
      kind: 'integer',
      text: '1',
      position: depth,
    });
    expect(parseFormula(`${opens}1`)).toEqual({
      error: { message: 'Unclosed parenthesis', position: depth - 1 },
    });
  });
});
