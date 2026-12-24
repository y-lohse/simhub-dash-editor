import { readToken, type Token } from '../formula/lexer';

export type TokenKind =
  | 'number'
  | 'text'
  | 'boolean'
  | 'date'
  | 'input'
  | 'function'
  | 'keyword'
  | 'operator'
  | 'punctuation';

export interface FormulaToken {
  readonly from: number;
  readonly to: number;
  readonly kind: TokenKind;
}

/**
 * The formula's tokens as the project's lexer reads them, so that the editor colours what the
 * evaluator computes; up to the first place the lexer cannot read.
 */
export function formulaTokens(source: string): FormulaToken[] {
  const tokens: FormulaToken[] = [];
  let token = readToken(source, 0);
  while (!('error' in token) && token.kind !== 'end') {
    const next = readToken(source, token.end);
    tokens.push({ from: token.position, to: token.end, kind: kindOf(token, next) });
    token = next;
  }
  return tokens;
}

function kindOf(
  token: Exclude<Token, { kind: 'end' }>,
  next: ReturnType<typeof readToken>,
): TokenKind {
  if (token.kind === 'symbol') {
    if (['(', ')', ','].includes(token.text)) return 'punctuation';
    return /^[a-z]/i.test(token.text) ? 'keyword' : 'operator';
  }
  switch (token.node.kind) {
    case 'integer':
    case 'decimal':
      return 'number';
    case 'string':
      return 'text';
    case 'boolean':
    case 'date':
      return token.node.kind;
    case 'parameter':
      return !('error' in next) && next.kind === 'symbol' && next.text === '('
        ? 'function'
        : 'input';
  }
}

export interface FormulaName {
  /** An input includes a variable, as `variable.Name`. */
  readonly kind: 'function' | 'input' | 'keyword' | 'boolean';
  readonly name: string;
}

/** The name at `position`, or ending there; null when there is none. */
export function nameAt(source: string, position: number): FormulaName | null {
  const tokens = formulaTokens(source);
  const read = ({ from, to, kind }: FormulaToken, index: number): FormulaName | null => {
    const written = source.slice(from, to);
    if (kind === 'function' || kind === 'input') {
      return { kind, name: written.startsWith('[') ? written.slice(1, -1) : written };
    }
    if (kind === 'keyword' || kind === 'boolean') return { kind, name: written };
    // `prop('name')` reads an input too.
    const call = tokens[index - 2];
    const token = kind === 'text' ? readToken(source, from) : null;
    return token !== null &&
      !('error' in token) &&
      token.kind === 'leaf' &&
      token.node.kind === 'string' &&
      call?.kind === 'function' &&
      source.slice(call.from, call.to).toLowerCase() === 'prop'
      ? { kind: 'input', name: token.node.value }
      : null;
  };
  const touching = tokens.flatMap((token, index) => {
    if (position < token.from || position > token.to) return [];
    const name = read(token, index);
    return name === null ? [] : [{ name, inside: position < token.to }];
  });
  return (touching.find((one) => one.inside) ?? touching[0])?.name ?? null;
}

/**
 * The offsets of the parenthesis next to `cursor` and of its partner; null without both. A
 * parenthesis inside a text or a name is not one.
 */
export function matchingParentheses(source: string, cursor: number): [number, number] | null {
  const parentheses = formulaTokens(source).filter(
    ({ from, kind }) => kind === 'punctuation' && source.charAt(from) !== ',',
  );
  // The one before the cursor first, as the one just typed.
  const near =
    parentheses.find(({ to }) => to === cursor) ?? parentheses.find(({ from }) => from === cursor);
  if (near === undefined) return null;
  const open: number[] = [];
  for (const { from } of parentheses) {
    if (source.charAt(from) === '(') {
      open.push(from);
      continue;
    }
    const partner = open.pop();
    if (partner !== undefined && (partner === near.from || from === near.from)) {
      return [partner, from];
    }
  }
  return null;
}
