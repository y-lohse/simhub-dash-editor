import { formulaNodes } from './formula-nodes';
import { readToken } from './lexer';
import { literalText } from './literal-text';
import { parseFormula } from './parse-formula';

/** The values of the strings written in an NCalc formula; null when it has a syntax error. */
export function stringLiterals(source: string): string[] | null {
  const parsed = parseFormula(source);
  if ('error' in parsed) return null;
  return formulaNodes(parsed.tree).flatMap((node) => (node.kind === 'string' ? [node.value] : []));
}

/** Only complete string tokens change; spacing and escapes elsewhere stay exactly as written. */
export function renameLiteral(source: string, from: string, to: string): string {
  const parsed = parseFormula(source);
  if ('error' in parsed) return source;
  let next = source;
  for (const node of formulaNodes(parsed.tree)
    .filter((node) => node.kind === 'string' && node.value.toLowerCase() === from.toLowerCase())
    .sort((a, b) => b.position - a.position)) {
    const token = readToken(source, node.position);
    if (!('error' in token))
      next = next.slice(0, node.position) + literalText(to) + next.slice(token.end);
  }
  return next;
}
