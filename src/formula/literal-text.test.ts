import { describe, expect, it } from 'vitest';
import { evaluateFormula } from './evaluate-formula';
import { literalText } from './literal-text';
import { parseFormula } from './parse-formula';
import { testFormulaContext } from './test-fixtures/formula-context';

describe('literalText', () => {
  it.each([
    ['speed', "'speed'"],
    ["it's", "'it\\'s'"],
    ['say "hi"', `'say "hi"'`],
    ['a\\b\\', "'a\\\\b\\\\'"],
    ['one\r\ntwo\n\tthree', "'one\\r\\ntwo\\n\\tthree'"],
    ['bell\u0007', "'bell\\u0007'"],
    ['é 🏁 [x] #1#', "'é 🏁 [x] #1#'"],
  ])('writes the text %j as %s, which gives it back', (value, source) => {
    expect(literalText(value)).toBe(source);
    const parsed = parseFormula(source);
    if ('error' in parsed) throw new Error(parsed.error.message);
    expect(evaluateFormula(parsed, testFormulaContext())).toMatchObject({ value });
  });
});
