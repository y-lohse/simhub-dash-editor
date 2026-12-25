import { formulaNodes } from './formula-nodes';
import { parseFormula } from './parse-formula';

/** The values of the strings written in an NCalc formula; null when it has a syntax error. */
export function stringLiterals(source: string): string[] | null {
  const parsed = parseFormula(source);
  if ('error' in parsed) return null;
  return formulaNodes(parsed.tree).flatMap((node) => (node.kind === 'string' ? [node.value] : []));
}
