import type { FormulaNode } from './syntax';

const sourceRanges = new WeakMap<FormulaNode, { source: string; start: number; end: number }>();

export function recordArgumentSource(
  node: FormulaNode,
  source: string,
  start: number,
  end: number,
): void {
  sourceRanges.set(node, { source, start, end });
}

export function argumentSource(node: FormulaNode | undefined): string | undefined {
  const range = node && sourceRanges.get(node);
  return range?.source.slice(range.start, range.end).replace(/^[\s\u0085]+|[\s\u0085]+$/g, '');
}
