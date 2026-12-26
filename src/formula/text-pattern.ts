import { parseFormula } from './parse-formula';
import type { FormulaNode } from './syntax';

/** The pattern of any text. */
export const ANY_TEXT = '[^]*';

/**
 * A regular expression, as text and to be matched whatever the case, for the texts the formula can
 * give: `'gear' + [Gear]` gives those that start with “gear”. `variable` gives the pattern of a
 * variable's.
 */
export function textPattern(source: string, variable: (name: string) => string): string {
  const parsed = parseFormula(source);
  if ('error' in parsed) return ANY_TEXT;
  const of = (node: FormulaNode): string => {
    switch (node.kind) {
      case 'string':
        return node.value.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');
      case 'integer':
        return node.text;
      case 'parameter':
        return /^variable\./i.test(node.name)
          ? `(?:${variable(node.name.slice('variable.'.length))})`
          : ANY_TEXT;
      case 'binary':
        return isText(node) ? of(node.left) + of(node.right) : ANY_TEXT;
      case 'conditional':
        return oneOf([node.whenTrue, node.whenFalse]);
      case 'call':
        switch (node.name.toLowerCase()) {
          case 'if':
            return oneOf(node.args.slice(1));
          case 'isnull':
            return node.args.length === 2 ? oneOf(node.args) : ANY_TEXT;
          case 'lcase':
          case 'ucase':
            return oneOf(node.args);
          default:
            return ANY_TEXT;
        }
      default:
        return ANY_TEXT;
    }
  };
  const oneOf = (nodes: readonly FormulaNode[]) => `(?:${nodes.map(of).join('|')})`;
  return of(parsed.tree);
}

/** Whether `+` joins texts there, rather than adding numbers. */
function isText(node: FormulaNode): boolean {
  return (
    node.kind === 'string' ||
    (node.kind === 'binary' && node.operator === '+' && (isText(node.left) || isText(node.right)))
  );
}
