// What stands around a cursor, read piece by piece so that a formula still being typed, which does
// not parse, can be helped with.
import { readToken } from './lexer';

export interface Lexeme {
  readonly kind: 'word' | 'number' | 'text' | 'date' | 'name' | 'symbol';
  readonly from: number;
  readonly to: number;
  /** False for a text, date or bracketed name without its closing character. */
  readonly closed: boolean;
}

const space = /[\s\u0085]*/y;
const word = /[\p{L}_][\p{L}\p{M}\p{N}_]*/uy;
const nameCharacters = /[\p{L}\p{M}\p{N}_. ]*/uy;
const dateCharacters = /[^#\r\n]*/y;

function matchAt(pattern: RegExp, source: string, position: number): string {
  pattern.lastIndex = position;
  return pattern.exec(source)?.[0] ?? '';
}

function quoted(source: string, from: number): Lexeme {
  const quote = source.charAt(from);
  let at = from + 1;
  while (at < source.length && !'\r\n'.includes(source.charAt(at))) {
    if (source.charAt(at) === quote) return { kind: 'text', from, to: at + 1, closed: true };
    at += source.charAt(at) === '\\' ? 2 : 1;
  }
  return { kind: 'text', from, to: Math.min(at, source.length), closed: false };
}

function date(source: string, from: number): Lexeme {
  const end = from + 1 + matchAt(dateCharacters, source, from + 1).length;
  const closed = source.charAt(end) === '#';
  return { kind: 'date', from, to: closed ? end + 1 : end, closed };
}

/**
 * A `[` typed before the rest of a formula would, to the evaluator, open a name reaching the next
 * `]`. A name holding what names don't is taken to be one still being typed.
 */
function bracketed(source: string, from: number): Lexeme {
  const close = source.indexOf(']', from + 1);
  if (close >= 0 && !/[[,'\r\n]/.test(source.slice(from + 1, close))) {
    return { kind: 'name', from, to: close + 1, closed: true };
  }
  const to = from + 1 + matchAt(nameCharacters, source, from + 1).length;
  return { kind: 'name', from, to, closed: false };
}

function lexemeAt(source: string, from: number): Lexeme {
  const first = source.charAt(from);
  // Double quotes are not NCalc, but what is typed between them is still meant as text.
  if (first === "'" || first === '"') return quoted(source, from);
  if (first === '#') return date(source, from);
  if (first === '[') return bracketed(source, from);
  const letters = matchAt(word, source, from);
  if (letters !== '') return { kind: 'word', from, to: from + letters.length, closed: true };
  const token = readToken(source, from);
  if ('error' in token) return { kind: 'symbol', from, to: from + 1, closed: true };
  const kind = token.kind === 'leaf' ? 'number' : 'symbol';
  return { kind, from, to: token.end, closed: true };
}

export function lexemes(source: string): Lexeme[] {
  const found: Lexeme[] = [];
  let at = matchAt(space, source, 0).length;
  while (at < source.length) {
    const lexeme = lexemeAt(source, at);
    found.push(lexeme);
    at = lexeme.to + matchAt(space, source, lexeme.to).length;
  }
  return found;
}

/** What is being written at a cursor. */
export interface CompletionContext {
  /** An input or variable after `[`, or a name such as a function's. */
  readonly kind: 'input' | 'name';
  /** Where it begins, the `[` included. */
  readonly from: number;
  /** Where what is already written of it ends, at or after the cursor. */
  readonly end: number;
  /** An input's name with its `]`. */
  readonly closed: boolean;
  /** What is written of the name up to the cursor. */
  readonly typed: string;
}

/**
 * Null inside a text, a date or a number, and, unless `explicit`ly asked, where no name is being
 * written.
 */
export function completionContext(
  source: string,
  position: number,
  explicit: boolean,
): CompletionContext | null {
  const all = lexemes(source);
  const index = all.findIndex(
    ({ kind, from, to, closed }) =>
      kind !== 'symbol' &&
      from < position &&
      (position < to || (position === to && (!closed || kind === 'word' || kind === 'number'))),
  );
  const at = all[index];
  if (at?.kind === 'name') {
    const { from, to: end, closed } = at;
    return { kind: 'input', from, end, closed, typed: source.slice(from + 1, position) };
  }
  if (at?.kind === 'word') {
    const before = all[index - 1];
    // `1e` is a number being written.
    if (before?.kind === 'number' && before.to === at.from) return null;
    const { from, to: end } = at;
    return { kind: 'name', from, end, closed: false, typed: source.slice(from, position) };
  }
  if (at !== undefined || !explicit || /\d\.$/.test(source.slice(0, position))) return null;
  const next = all.find((one) => one.from === position && one.kind === 'word');
  return { kind: 'name', from: position, end: next?.to ?? position, closed: false, typed: '' };
}

export interface EnclosingCall {
  readonly name: string;
  /** Where the function's name begins. */
  readonly from: number;
  /** Which argument the cursor is in, from 0. */
  readonly argument: number;
}

/** The innermost function call around `position`; null outside every call. */
export function enclosingCall(source: string, position: number): EnclosingCall | null {
  // Null for parentheses that are not a call's.
  const open: (EnclosingCall | null)[] = [];
  let before: Lexeme | undefined;
  for (const lexeme of lexemes(source)) {
    if (lexeme.from >= position) break;
    const text = lexeme.kind === 'symbol' ? source.slice(lexeme.from, lexeme.to) : '';
    if (text === '(') {
      const name = before?.kind === 'word' ? source.slice(before.from, before.to) : '';
      open.push(
        before === undefined || name === '' || /^(and|or|not|true|false)$/i.test(name)
          ? null
          : { name, from: before.from, argument: 0 },
      );
    } else if (text === ')') {
      open.pop();
    } else if (text === ',') {
      const call = open.at(-1);
      if (call) open[open.length - 1] = { ...call, argument: call.argument + 1 };
    }
    before = lexeme;
  }
  return open.findLast((call) => call !== null) ?? null;
}
