import { parseFormula } from './parse-formula';
import type { FormulaNode } from './syntax';

/** The values of the strings written in an NCalc formula; null when it has a syntax error. */
export function stringLiterals(source: string): string[] | null {
  const parsed = parseFormula(source);
  if ('error' in parsed) return null;
  const found: string[] = [];
  const pending: FormulaNode[] = [parsed.tree];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    switch (node.kind) {
      case 'string':
        found.push(node.value);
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
      case 'call':
        pending.push(...node.args);
        break;
      default:
        break;
    }
  }
  return found;
}
