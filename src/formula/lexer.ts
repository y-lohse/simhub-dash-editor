import type { FormulaError, Leaf } from './syntax';

export type Token = { position: number; end: number } & (
  { kind: 'leaf'; node: Leaf } | { kind: 'symbol'; text: string } | { kind: 'end' }
);

const whitespace = /[\s\u0085]*/y;
const number = /(?:\d*\.\d+(?:[Ee][+-]?\d+)?|\d+(?:[Ee][+-]?\d+)?)/y;
const word = /[a-zA-Z_][a-zA-Z_0-9]*/y;
const signedExponent = /[Ee][+-]/y;
const symbol = /\|\||&&|==|!=|<>|<=|>=|<<|>>|[?:(),|^&=<>+*/%!~-]/y;
const hex = /^[0-9a-fA-F]{4}$/;
const escapes = new Map([
  ['n', '\n'],
  ['r', '\r'],
  ['t', '\t'],
  ["'", "'"],
  ['\\', '\\'],
]);

function match(pattern: RegExp, source: string, position: number): string | undefined {
  pattern.lastIndex = position;
  return pattern.exec(source)?.[0];
}

function leaf(node: Leaf, end: number): Token {
  return { kind: 'leaf', node, position: node.position, end };
}

function readString(source: string, position: number): Token | { error: FormulaError } {
  let value = '';
  for (let cursor = position + 1; cursor < source.length; cursor++) {
    const character = source.charAt(cursor);
    if (character === "'") return leaf({ kind: 'string', value, position }, cursor + 1);
    if (character.charCodeAt(0) < 32) {
      return {
        error: { message: 'Unescaped control character in string literal', position: cursor },
      };
    }
    if (character !== '\\') {
      value += character;
      continue;
    }
    const escape = source.charAt(cursor + 1);
    if (escape === '') break;
    if (escape === 'u') {
      const digits = source.slice(cursor + 2, cursor + 6);
      if (!hex.test(digits)) {
        return {
          error: { message: 'Expected four hexadecimal digits after \\u', position: cursor },
        };
      }
      const code = Number.parseInt(digits, 16);
      value += code >= 0xd800 && code <= 0xdfff ? '\uFFFD' : String.fromCharCode(code);
      cursor += 5;
      continue;
    }
    const decoded = escapes.get(escape);
    if (decoded === undefined) {
      return { error: { message: `Unknown string escape \\${escape}`, position: cursor } };
    }
    value += decoded;
    cursor++;
  }
  return { error: { message: 'Unclosed string literal', position } };
}

export function readToken(source: string, offset: number): Token | { error: FormulaError } {
  const position = offset + (match(whitespace, source, offset)?.length ?? 0);
  const first = source.charAt(position);
  if (first === '') return { kind: 'end', position, end: position };
  if (first === "'") return readString(source, position);
  if (first === '[' || first === '#') {
    const close = source.indexOf(first === '[' ? ']' : '#', position + 1);
    if (close < 0) {
      return {
        error: {
          message: first === '[' ? 'Unclosed bracketed name' : 'Unclosed date literal',
          position,
        },
      };
    }
    const text = source.slice(position + 1, close);
    return leaf(
      first === '['
        ? { kind: 'parameter', name: text, position }
        : { kind: 'date', text, position },
      close + 1,
    );
  }
  const numeric = match(number, source, position);
  if (numeric !== undefined) {
    const kind = /[.Ee]/.test(numeric) ? 'decimal' : 'integer';
    return leaf({ kind, text: numeric, position }, position + numeric.length);
  }
  if (match(signedExponent, source, position) !== undefined) {
    return { error: { message: 'A signed exponent must follow a number', position } };
  }
  const name = match(word, source, position);
  if (name !== undefined) {
    const end = position + name.length;
    const keyword = name.toLowerCase();
    if (keyword === 'true' || keyword === 'false') {
      return leaf({ kind: 'boolean', value: keyword === 'true', position }, end);
    }
    if (keyword === 'or' || keyword === 'and' || keyword === 'not') {
      return { kind: 'symbol', text: keyword, position, end };
    }
    return leaf({ kind: 'parameter', name, position }, end);
  }
  const punctuation = match(symbol, source, position);
  if (punctuation !== undefined)
    return { kind: 'symbol', text: punctuation, position, end: position + punctuation.length };
  return { error: { message: `Unexpected character ${JSON.stringify(first)}`, position } };
}
