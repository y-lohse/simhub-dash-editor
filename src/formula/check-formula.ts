// What is wrong or doubtful in a formula as written, and where, without computing it.
import {
  undefinedVariable,
  unknownDriverField,
  unknownFunction,
  wrongArgumentCount,
} from './formula-messages';
import { acceptsArgumentCount, findFormulaFunction } from './function-table';
import { normaliseInputName } from './inputs';
import { driverFieldNames, driverSectorSeriesNames } from './leaderboard-functions';
import { readToken, type Token } from './lexer';
import { parseFormula } from './parse-formula';
import { nearestName } from './reference-search';
import { standardInputs } from './standard-inputs';
import type { FormulaError, FormulaNode } from './syntax';

export interface FormulaMark {
  /** A hint is about something that may well be right, such as a plugin's input. */
  readonly severity: 'error' | 'hint';
  readonly message: string;
  /** Half-open UTF-16 offsets; equal at a place without a character, as the end of the text. */
  readonly from: number;
  readonly to: number;
  /** True when writing further may well be what is missing. */
  readonly unfinished: boolean;
}

const inputNames = standardInputs.map((input) => input.fullName);
const knownInputs = new Set(inputNames);
const driverFields = new Set(driverFieldNames);
const driverSectorSeries = new Set(driverSectorSeriesNames);
const GAME_DATA = 'DataCorePlugin.GameData.';
const VARIABLE = /^variable\./i;

/** The formula's tokens, up to the first place the lexer cannot read. */
function tokensOf(source: string): Exclude<Token, { kind: 'end' }>[] {
  const tokens: Exclude<Token, { kind: 'end' }>[] = [];
  let token = readToken(source, 0);
  while (!('error' in token) && token.kind !== 'end') {
    tokens.push(token);
    token = readToken(source, token.end);
  }
  return tokens;
}

const isSymbol = (token: Token | undefined, text: string): boolean =>
  token?.kind === 'symbol' && token.text === text;

/** Where the syntax error is marked: its token, else its character. */
function syntaxMark(source: string, { message, position }: FormulaError): FormulaMark {
  const rest = source.slice(position);
  const token = readToken(source, position);
  // A parenthesis, quote, bracket or date that is not closed is marked where it opens.
  const opener = /^[([#']/.test(rest) && ('error' in token || rest.startsWith('('));
  const character = String.fromCodePoint(source.codePointAt(position) ?? 32);
  let length = 'error' in token ? character.length : token.end - position;
  if (opener) length = 1;
  if (rest === '' || /^[\r\n]/.test(rest)) length = 0;
  const unclosed = opener && (rest.startsWith('(') || 'error' in token);
  return {
    severity: 'error',
    message,
    from: position,
    to: position + length,
    unfinished: unclosed || rest.trim() === '',
  };
}

function nameMark(
  severity: FormulaMark['severity'],
  message: string,
  { position, end }: Token,
): FormulaMark {
  return { severity, message, from: position, to: end, unfinished: false };
}

/** The hint about reading `name`, if any: `variables` are those the formula's file has. */
function inputHint(name: string, variables: readonly string[]): string | undefined {
  if (VARIABLE.test(name)) {
    const variable = name.replace(VARIABLE, '');
    const lower = variable.toLowerCase();
    if (variables.some((one) => one.toLowerCase() === lower)) return undefined;
    const near = nearestName(variable, variables);
    return undefinedVariable(name, null, near);
  }
  return standardInputHint(name);
}

export function standardInputHint(name: string): string | undefined {
  const full = normaliseInputName(name);
  if (knownInputs.has(full)) return undefined;
  let near = nearestName(full, inputNames);
  // Written short, it is suggested short.
  if (!name.includes('.') && near?.startsWith(GAME_DATA)) near = near.slice(GAME_DATA.length);
  const unlisted = `${name} is not a standard input.`;
  return near === undefined
    ? `${unlisted} Fine if a plugin provides it; else check the name.`
    : `${unlisted} Did you mean [${near}]?`;
}

/** Errors in function names, and hints about inputs; they need no complete formula. */
function nameMarks(source: string, variables: readonly string[]): FormulaMark[] {
  const tokens = tokensOf(source);
  const hints = new Map<string, string | undefined>();
  const hintFor = (name: string) => {
    if (!hints.has(name)) hints.set(name, inputHint(name, variables));
    return hints.get(name);
  };
  return tokens.flatMap((token, index): FormulaMark[] => {
    if (token.kind !== 'leaf') return [];
    const { node } = token;
    if (node.kind === 'parameter' && isSymbol(tokens[index + 1], '(')) {
      const entry = findFormulaFunction(node.name);
      if (!entry) return [nameMark('error', unknownFunction(node.name), token)];
      const fields = entry.name === 'driversector' ? driverSectorSeries : driverFields;
      return entry.match === 'prefix' &&
        !fields.has(node.name.toLowerCase().slice(entry.name.length))
        ? [nameMark('error', unknownDriverField(node.name), token)]
        : [];
    }
    let name: string | undefined;
    if (node.kind === 'parameter') name = node.name;
    // `prop('name')` reads an input too, unless the name is computed.
    const call = tokens[index - 2];
    const next = tokens[index + 1];
    if (
      node.kind === 'string' &&
      isSymbol(tokens[index - 1], '(') &&
      (isSymbol(next, ')') || isSymbol(next, ',')) &&
      call?.kind === 'leaf' &&
      call.node.kind === 'parameter' &&
      call.node.name.toLowerCase() === 'prop'
    ) {
      name = node.value;
    }
    const hint = name === undefined ? undefined : hintFor(name);
    return hint === undefined ? [] : [nameMark('hint', hint, token)];
  });
}

function children(node: FormulaNode): readonly FormulaNode[] {
  switch (node.kind) {
    case 'call':
      return node.args;
    case 'unary':
      return [node.operand];
    case 'binary':
      return [node.left, node.right];
    case 'conditional':
      return [node.condition, node.whenTrue, node.whenFalse];
    default:
      return [];
  }
}

function countMarks(source: string, tree: FormulaNode): FormulaMark[] {
  const marks: FormulaMark[] = [];
  // A list, not recursion: formulas nest deeper than the call stack.
  const nodes: FormulaNode[] = [tree];
  for (let node = nodes.pop(); node; node = nodes.pop()) {
    for (const child of children(node)) nodes.push(child);
    if (node.kind !== 'call') continue;
    const entry = findFormulaFunction(node.name);
    if (!entry || acceptsArgumentCount(entry.counts, node.args.length)) continue;
    const token = readToken(source, node.position);
    if ('error' in token) continue;
    const message = wrongArgumentCount(node.name, entry.counts, node.args.length);
    marks.push(nameMark('error', message, token));
  }
  return marks;
}

/**
 * The formula's marks in the order of the text. `variables` are the names a formula of its file can
 * read as `[variable.…]`.
 */
export function checkFormula(source: string, variables: readonly string[]): FormulaMark[] {
  if (source.trim() === '') return [];
  const parsed = parseFormula(source);
  const marks = [
    ...('error' in parsed ? [syntaxMark(source, parsed.error)] : countMarks(source, parsed.tree)),
    ...nameMarks(source, variables),
  ];
  return marks.sort((a, b) => a.from - b.from);
}

/**
 * Where `node` of a formula that parses is written, with the parentheses grouping inside it; what a
 * failure of computing is placed on.
 */
export function partOf(source: string, node: FormulaNode): { from: number; to: number } {
  const tokens = tokensOf(source);
  const start = tokens.findIndex((token) => token.position === node.position);
  // Down to the node's last written leaf or call.
  let last = node;
  while (last.kind !== 'call') {
    const next = children(last).at(-1);
    if (!next) break;
    last = next;
  }
  let end = tokens.findIndex((token) => token.position === last.position);
  if (start < 0 || end < 0) return { from: node.position, to: node.position };
  if (last.kind === 'call') {
    let open = 0;
    while (++end < tokens.length) {
      if (isSymbol(tokens[end], '(')) open++;
      else if (isSymbol(tokens[end], ')') && --open === 0) break;
    }
  }
  let depth = 0;
  let lowest = 0;
  const step = (token: Token | undefined) => {
    if (isSymbol(token, '(')) depth++;
    else if (isSymbol(token, ')')) depth--;
    lowest = Math.min(lowest, depth);
  };
  for (let i = start; i <= end; i++) step(tokens[i]);
  // Groups closing inside the part opened before it; those still open close after it.
  let first = start;
  for (let missing = -lowest; missing > 0 && first > 0;) {
    const token = tokens[--first];
    if (isSymbol(token, '(')) missing--;
    else if (isSymbol(token, ')')) missing++;
  }
  for (depth -= lowest; depth > 0 && end < tokens.length - 1;) step(tokens[++end]);
  return { from: tokens[first]?.position ?? node.position, to: tokens[end]?.end ?? source.length };
}
