// What a formula takes from the dashboard it is written in, by its parsed form, and replacing parts
// of its text.
import { formulaNodes } from './formula-nodes';
import { literalText } from './literal-text';
import { readToken } from './lexer';
import { parseFormula } from './parse-formula';
import type { FormulaNode } from './syntax';
import { writtenStart } from './variable-reads';

const VARIABLE = /^variable\./i;

export interface FormulaCall {
  /** In lower case. */
  readonly name: string;
  readonly args: readonly FormulaNode[];
  /** Where the whole call is in the formula. */
  readonly start: number;
  readonly end: number;
}

export interface FormulaReads {
  /** The names of the variables read, as written. */
  readonly variables: readonly string[];
  /** What each name that `prop` is given as a computation starts with; empty for anything. */
  readonly computedNames: readonly string[];
  readonly calls: readonly FormulaCall[];
}

/** Null for a formula with a syntax error. */
export function formulaReads(source: string): FormulaReads | null {
  const parsed = parseFormula(source);
  if ('error' in parsed) return null;
  const variables: string[] = [];
  const computedNames: string[] = [];
  const calls: FormulaCall[] = [];
  const read = (name: string) => {
    if (VARIABLE.test(name)) variables.push(name.replace(VARIABLE, ''));
  };
  // The argument of `prop`: a written name, one of two, or a computed one.
  const named = (node: FormulaNode): void => {
    if (node.kind === 'string') read(node.value);
    else if (node.kind === 'conditional') {
      named(node.whenTrue);
      named(node.whenFalse);
    } else computedNames.push(writtenStart(node));
  };
  for (const node of formulaNodes(parsed.tree)) {
    if (node.kind === 'parameter') read(node.name);
    if (node.kind !== 'call') continue;
    const name = node.name.toLowerCase();
    const [first] = node.args;
    if (name === 'prop' && first !== undefined) named(first);
    calls.push({ name, args: node.args, start: node.position, end: endOf(source, node) });
  }
  return { variables, computedNames, calls };
}

/** Behind the call's closing parenthesis. */
function endOf(source: string, node: Extract<FormulaNode, { kind: 'call' }>): number {
  const last = node.argumentRanges.at(-1);
  // Without arguments: the name, then both parentheses.
  const from = last?.end ?? next(source, next(source, node.position));
  return next(source, from);
}

function next(source: string, offset: number): number {
  const token = readToken(source, offset);
  // The formula parsed, so its tokens read.
  if ('error' in token) throw new Error('The formula does not read again');
  return token.end;
}

export interface Replacement {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** `source` with parts of it, none inside another, replaced. */
export function withReplacements(source: string, replacements: readonly Replacement[]): string {
  return replacements
    .toSorted((a, b) => b.start - a.start)
    .reduce(
      (text, { start, end, text: written }) => text.slice(0, start) + written + text.slice(end),
      source,
    );
}

/** The formula that reads the variable. */
export function variableRead(name: string): string {
  const input = `variable.${name}`;
  // A name between brackets ends at the first one that closes.
  return name.includes(']') ? `prop(${literalText(input)})` : `[${input}]`;
}
