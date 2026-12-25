import { readToken } from './lexer';
import type {
  ArgumentRange,
  BinaryOperator,
  FormulaNode,
  ParseResult,
  UnaryOperator,
} from './syntax';

export type {
  BinaryOperator,
  FormulaError,
  FormulaNode,
  ParseResult,
  ParsedFormula,
  UnaryOperator,
} from './syntax';

interface Binary {
  operator: BinaryOperator;
  precedence: number;
  rightAssociative: boolean;
}

const levels: readonly (readonly (readonly [BinaryOperator, ...string[]])[])[] = [
  [['or', '||']],
  [['and', '&&']],
  [['|']],
  [['^']],
  [['&']],
  [
    ['=', '=='],
    ['!=', '<>'],
  ],
  [['<'], ['<='], ['>'], ['>=']],
  [['<<'], ['>>']],
  [['+'], ['-']],
  [['*'], ['/'], ['%']],
];
const binary = new Map<string, Binary>();
for (const [precedence, level] of levels.entries()) {
  for (const [operator, ...aliases] of level) {
    const info = { operator, precedence, rightAssociative: operator === 'or' || operator === '|' };
    for (const spelling of [operator, ...aliases]) binary.set(spelling, info);
  }
}
const unary = new Map<string, UnaryOperator>([
  ['!', '!'],
  ['not', '!'],
  ['-', '-'],
  ['~', '~'],
]);

/** Every spelling of the unary and binary operators. */
export const operatorSpellings = {
  unary: [...unary.keys()],
  binary: [...binary.keys()],
};

type Context =
  | { kind: 'root' }
  | { kind: 'group'; open: number }
  | {
      kind: 'call';
      open: number;
      name: string;
      position: number;
      args: FormulaNode[];
      argumentRanges: ArgumentRange[];
      argumentStart: number;
    };

interface Frame {
  context: Context;
  pending: { binary: Binary; left: FormulaNode }[];
  operand: FormulaNode | undefined;
  prefix: { operator: UnaryOperator; position: number } | undefined;
  conditional: { condition: FormulaNode; whenTrue: FormulaNode | undefined } | undefined;
}

function frameFor(context: Context): Frame {
  return { context, pending: [], operand: undefined, prefix: undefined, conditional: undefined };
}

function setPrimary(frame: Frame, primary: FormulaNode): void {
  frame.operand = frame.prefix ? { kind: 'unary', ...frame.prefix, operand: primary } : primary;
  frame.prefix = undefined;
}

function reduce(frame: Frame, right: FormulaNode, next?: Binary): FormulaNode {
  let pending = frame.pending.at(-1);
  while (
    pending &&
    (!next ||
      pending.binary.precedence > next.precedence ||
      (pending.binary.precedence === next.precedence && !next.rightAssociative))
  ) {
    const { left, binary } = pending;
    right = { kind: 'binary', operator: binary.operator, left, right, position: left.position };
    frame.pending.pop();
    pending = frame.pending.at(-1);
  }
  return right;
}

function error(message: string, position: number): ParseResult {
  return { error: { message, position } };
}

const UNCLOSED_PARENTHESIS = 'This “(” has no matching “)”. Add one.';

/** Where a value was expected and `found` stands. */
function missingValue(found: string): string {
  return found === ''
    ? 'Something is missing here. Add a value, an [input] or a function.'
    : `“${found}” cannot stand here. Put a value before it, or remove it.`;
}

/** What follows a complete value and cannot. */
function unexpected(found: string): string {
  if (found === ')') return 'This “)” has no matching “(”. Remove it, or add the “(”.';
  return `“${found}” follows a complete value. Add an operator or a comma before it, or remove it.`;
}

function trimArgumentRange(source: string, start: number, end: number): ArgumentRange {
  const whitespace = /[\s\u0085]/;
  while (start < end && whitespace.test(source.charAt(start))) start++;
  while (end > start && whitespace.test(source.charAt(end - 1))) end--;
  return { start, end };
}

/** Node positions, errors and half-open argument ranges use zero-based UTF-16 offsets. */
export function parseFormula(source: string): ParseResult {
  const parents: Frame[] = [];
  let frame = frameFor({ kind: 'root' });
  let token = readToken(source, 0);
  while (!('error' in token)) {
    const current = token;
    const { position, end } = current;
    const symbol = current.kind === 'symbol' ? current.text : undefined;
    const { context, operand, conditional } = frame;

    if (current.kind === 'end' && context.kind !== 'root') {
      return error(UNCLOSED_PARENTHESIS, context.open);
    }

    if (!operand) {
      const prefix = symbol === undefined ? undefined : unary.get(symbol);
      if (prefix && !frame.prefix) {
        frame.prefix = { operator: prefix, position };
      } else if (symbol === '(') {
        parents.push(frame);
        frame = frameFor({ kind: 'group', open: position });
      } else if (current.kind === 'leaf') {
        const node = current.node;
        token = readToken(source, end);
        if (
          node.kind === 'parameter' &&
          !('error' in token) &&
          token.kind === 'symbol' &&
          token.text === '('
        ) {
          parents.push(frame);
          frame = frameFor({
            kind: 'call',
            open: token.position,
            name: node.name,
            position,
            args: [],
            argumentRanges: [],
            argumentStart: token.end,
          });
          token = readToken(source, token.end);
        } else {
          setPrimary(frame, node);
        }
        continue;
      } else if (
        symbol === ')' &&
        context.kind === 'call' &&
        context.args.length === 0 &&
        frame.pending.length === 0 &&
        !frame.prefix &&
        !conditional
      ) {
        const parent = parents.pop();
        if (!parent) throw new Error('Call frame has no parent');
        frame = parent;
        setPrimary(frame, {
          kind: 'call',
          name: context.name,
          args: context.args,
          argumentRanges: context.argumentRanges,
          position: context.position,
        });
      } else {
        return error(missingValue(source.slice(position, end)), position);
      }
    } else {
      const next = symbol === undefined ? undefined : binary.get(symbol);
      if (next) {
        frame.pending.push({ binary: next, left: reduce(frame, operand, next) });
        frame.operand = undefined;
      } else if (symbol === '?') {
        if (conditional) {
          return error('Put parentheses around a second “? :”: a ? b : (c ? d : e).', position);
        }
        frame.conditional = { condition: reduce(frame, operand), whenTrue: undefined };
        frame.operand = undefined;
      } else if (symbol === ':' && conditional && !conditional.whenTrue) {
        conditional.whenTrue = reduce(frame, operand);
        frame.operand = undefined;
      } else if (
        current.kind === 'end' ||
        (symbol === ')' && context.kind !== 'root') ||
        (symbol === ',' && context.kind === 'call')
      ) {
        if (conditional && !conditional.whenTrue)
          return error('Add “:” and the value for when the “?” condition is false.', position);
        const value = reduce(frame, operand);
        const tree: FormulaNode = conditional?.whenTrue
          ? {
              kind: 'conditional',
              condition: conditional.condition,
              whenTrue: conditional.whenTrue,
              whenFalse: value,
              position: conditional.condition.position,
            }
          : value;
        if (current.kind === 'end') return { tree, source };
        if (context.kind === 'call') {
          context.args.push(tree);
          context.argumentRanges.push(trimArgumentRange(source, context.argumentStart, position));
          context.argumentStart = end;
        }
        if (symbol === ',') {
          frame.conditional = undefined;
          frame.operand = undefined;
        } else {
          const parent = parents.pop();
          if (!parent) throw new Error('Parenthesized frame has no parent');
          frame = parent;
          setPrimary(
            frame,
            context.kind === 'call'
              ? {
                  kind: 'call',
                  name: context.name,
                  args: context.args,
                  argumentRanges: context.argumentRanges,
                  position: context.position,
                }
              : tree,
          );
        }
      } else {
        return error(unexpected(source.slice(position, end)), position);
      }
    }
    token = readToken(source, end);
  }
  return token;
}
