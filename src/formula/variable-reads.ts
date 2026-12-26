// Rewriting the variable a formula reads, by its parsed form, so that everything else in the text
// stays as written.
import { readToken } from './lexer';
import { parseFormula } from './parse-formula';
import type { FormulaNode } from './syntax';

const PREFIX = 'variable.';

export interface RenamedReads {
  /** The formula with every read of the variable renamed; the given text when it has none. */
  readonly source: string;
  /** A `prop` call builds its name, which may then be this variable's. */
  readonly mayBuildName: boolean;
}

interface Replacement {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/**
 * Renames the variable `from`, matched without regard to case, to `to`: in `[variable.from]` and in
 * `prop('variable.from')`. Null for a formula with a syntax error.
 */
export function renameVariableReads(source: string, from: string, to: string): RenamedReads | null {
  const parsed = parseFormula(source);
  if ('error' in parsed) return null;
  const target = `${PREFIX}${from}`.toLowerCase();
  const replacements: Replacement[] = [];
  let mayBuildName = false;

  // The argument of `prop`: a written name, one of two, or a name computed from parts.
  const name = (node: FormulaNode): void => {
    if (node.kind === 'string') {
      if (node.value.toLowerCase() === target) replacements.push(literal(source, node, to));
    } else if (node.kind === 'conditional') {
      name(node.whenTrue);
      name(node.whenFalse);
    } else {
      const start = writtenStart(node).toLowerCase();
      mayBuildName ||= target.startsWith(start) || start.startsWith(target);
    }
  };

  const pending: FormulaNode[] = [parsed.tree];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    switch (node.kind) {
      case 'parameter':
        // Only a bracketed name can hold the dot.
        if (node.name.toLowerCase() === target) {
          const start = node.position + 1 + PREFIX.length;
          replacements.push({ start, end: node.position + 1 + node.name.length, text: to });
        }
        break;
      case 'unary':
        pending.push(node.operand);
        break;
      case 'binary':
        pending.push(node.left, node.right);
        break;
      case 'conditional':
        pending.push(node.condition, node.whenTrue, node.whenFalse);
        break;
      case 'call': {
        const [first] = node.args;
        if (node.name.toLowerCase() === 'prop' && first !== undefined) name(first);
        pending.push(...node.args);
        break;
      }
      default:
        break;
    }
  }

  replacements.sort((a, b) => b.start - a.start);
  const renamed = replacements.reduce(
    (text, { start, end, text: written }) => text.slice(0, start) + written + text.slice(end),
    source,
  );
  return { source: renamed, mayBuildName };
}

/** The literal text a computed name starts with; empty when it can start with anything. */
export function writtenStart(node: FormulaNode): string {
  let first = node;
  while (first.kind === 'binary' && first.operator === '+') first = first.left;
  return first.kind === 'string' ? first.value : '';
}

/** What replaces a string literal that names the variable, between its quotes. */
function literal(
  source: string,
  node: Extract<FormulaNode, { kind: 'string' }>,
  to: string,
): Replacement {
  const token = readToken(source, node.position);
  // The formula parsed, so the literal reads.
  if ('error' in token) throw new Error('The string literal does not read again');
  const start = node.position + 1;
  const end = token.end - 1;
  // The prefix stays as written, unless it is written with escapes.
  return source.slice(start, start + PREFIX.length).toLowerCase() === PREFIX
    ? { start: start + PREFIX.length, end, text: escaped(to) }
    : { start, end, text: escaped(node.value.slice(0, PREFIX.length) + to) };
}

function escaped(text: string): string {
  return text.replace(/[\\']/g, '\\$&');
}
