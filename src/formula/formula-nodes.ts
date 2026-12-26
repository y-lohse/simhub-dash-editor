import type { FormulaNode } from './syntax';

/** Every part of a formula: `tree` and all that is in it, in no particular order. */
export function formulaNodes(tree: FormulaNode): FormulaNode[] {
  const found: FormulaNode[] = [];
  const pending = [tree];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    found.push(node);
    switch (node.kind) {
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
