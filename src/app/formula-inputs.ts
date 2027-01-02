import { standardInputHint } from '../formula/check-formula';
import { normaliseInputName } from '../formula/inputs';
import { readToken } from '../formula/lexer';
import { standardInputs } from '../formula/standard-inputs';
import type { InputUse } from '../model/input-finder';
import { formulaTokens } from './formula-tokens';

const types = new Map(standardInputs.map((input) => [input.fullName, input.type]));

export function formulaInput(name: string): InputUse {
  return { name, type: types.get(name) ?? 'unknown', uses: [] };
}

/**
 * The inputs a formula reads, in the order first written. Read from its tokens, not its tree, so
 * that they stay listed while the formula is incomplete.
 */
export function formulaInputs(source: string): InputUse[] {
  const tokens = formulaTokens(source);
  const names = new Set<string>();
  const add = (name: string) => {
    if (!/^variable\./i.test(name)) names.add(normaliseInputName(name));
  };
  tokens.forEach(({ from, kind }, index) => {
    const token = readToken(source, from);
    if ('error' in token || token.kind !== 'leaf') return;
    const { node } = token;
    if (kind === 'input' && node.kind === 'parameter') add(node.name);
    // `prop('name')` reads an input too.
    const call = tokens[index - 2];
    if (
      node.kind === 'string' &&
      call?.kind === 'function' &&
      source.slice(call.from, call.to).toLowerCase() === 'prop'
    ) {
      add(node.value);
    }
  });
  return [...names].map(formulaInput);
}

/**
 * What may be wrong with the values `supplied`, and with the inputs of `expression`, the formula
 * being tried. `read` is every input the dashboard reads; its own doubtful ones are for `check`.
 */
export function inputWarnings(
  read: readonly string[],
  supplied: readonly string[],
  expression = '',
): string[] {
  const tried = formulaInputs(expression).map(({ name }) => name);
  const used = new Set([...read, ...tried]);
  const warnings: string[] = [];
  for (const name of supplied) {
    if (!used.has(name)) warnings.push(`--set ${name} is not read by the dashboard or formula.`);
  }
  for (const name of new Set([...tried, ...supplied])) {
    const hint = standardInputHint(name);
    if (hint) warnings.push(hint);
  }
  return warnings;
}
