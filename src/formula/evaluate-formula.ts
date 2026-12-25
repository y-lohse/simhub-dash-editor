import { toBoolean } from './conversions';
import { parseDateTicks } from './dates';
import { acceptsArgumentCount, findFormulaFunction, type FormulaSteps } from './function-table';
import type { FormulaContext } from './formula-context';
import { unknownFunction, wrongArgumentCount } from './formula-messages';
import { readFormulaInput } from './inputs';
import { arithmetic, bitOperand, bitwise, comparison, isBitwise } from './operators';
import type { FormulaNode, ParsedFormula } from './syntax';
import {
  double,
  int32,
  integerLiteral,
  isProblem,
  problem,
  type ComputedValue,
  type FormulaValue,
} from './values';

export type { FormulaContext } from './formula-context';
export type { FormulaValue } from './values';

export type EvaluationResult =
  { value: FormulaValue } | { error: { reason: string; position: number } };

function* call(
  node: Extract<FormulaNode, { kind: 'call' }>,
  source: string,
  context: FormulaContext,
): FormulaSteps<ComputedValue> {
  const entry = findFormulaFunction(node.name);
  if (!entry) return problem(unknownFunction(node.name));
  if (!acceptsArgumentCount(entry.counts, node.args.length)) {
    return problem(wrongArgumentCount(node.name, entry.counts, node.args.length));
  }
  if (!entry.implementation)
    return problem(`not supported yet: ${node.name}. The editor cannot compute it.`);
  return yield* entry.implementation({
    name: node.name.toLowerCase(),
    args: node.args,
    *arg(index) {
      const argument = node.args[index];
      if (!argument) throw new Error(`Function ${node.name} requested a nonexistent argument`);
      return yield argument;
    },
    argumentSource(index) {
      const range = node.argumentRanges[index];
      if (!range) throw new Error(`Function ${node.name} requested a nonexistent argument range`);
      return source.slice(range.start, range.end);
    },
    context,
  });
}

const mustBeBoolean = (what: string): string =>
  `${what} cannot be converted to true or false. Compare it, as in x > 0.`;

function* binary(node: Extract<FormulaNode, { kind: 'binary' }>): FormulaSteps<ComputedValue> {
  const { operator } = node;
  const left = yield node.left;
  if (operator === 'and' || operator === 'or') {
    const condition = toBoolean(left);
    if (condition === undefined) return problem(mustBeBoolean(`The left side of “${operator}”`));
    if (condition === (operator === 'or')) return condition;
    return toBoolean(yield node.right) ?? problem(mustBeBoolean(`The right side of “${operator}”`));
  }
  if (isBitwise(operator)) {
    const a = bitOperand(left);
    if (a === undefined) return problem('Left operand cannot be converted to UInt16');
    const b = bitOperand(yield node.right);
    return b === undefined
      ? problem('Right operand cannot be converted to UInt16')
      : bitwise(operator, a, b);
  }
  const right = yield node.right;
  switch (operator) {
    case '+':
    case '-':
    case '*':
    case '/':
    case '%':
      return arithmetic(operator, left, right);
    default:
      return comparison(operator, left, right);
  }
}

function* steps(
  node: FormulaNode,
  source: string,
  context: FormulaContext,
): FormulaSteps<ComputedValue> {
  switch (node.kind) {
    case 'integer':
      return integerLiteral(node.text);
    case 'decimal': {
      const value = Number(node.text);
      return Number.isFinite(value)
        ? double(value)
        : problem('Floating-point literal is outside Double range');
    }
    case 'date': {
      const ticks = parseDateTicks(node.text, context.referenceDate);
      return ticks === undefined
        ? problem('Invalid invariant DateTime literal. Write it as #12/31/2026 14:30:00#.')
        : { kind: 'date', ticks };
    }
    case 'boolean':
    case 'string':
      return node.value;
    case 'parameter':
      return readFormulaInput(context, node.name);
    case 'call':
      return yield* call(node, source, context);
    case 'binary':
      return yield* binary(node);
    case 'conditional': {
      const condition = toBoolean(yield node.condition);
      if (condition === undefined) return problem(mustBeBoolean('The condition'));
      return yield condition ? node.whenTrue : node.whenFalse;
    }
    case 'unary': {
      const operand = yield node.operand;
      switch (node.operator) {
        case '-':
          return arithmetic('-', int32(0), operand);
        case '!': {
          const value = toBoolean(operand);
          return value === undefined ? problem(mustBeBoolean('The value after “!”')) : !value;
        }
        case '~': {
          const value = bitOperand(operand);
          return value === undefined
            ? problem('Operand cannot be converted to UInt16')
            : int32(~value);
        }
      }
    }
  }
}

function nonFinite(value: FormulaValue): value is Extract<FormulaValue, { value: number }> {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value.kind === 'double' || value.kind === 'single') &&
    !Number.isFinite(value.value)
  );
}

export function evaluateFormula(
  { tree, source }: ParsedFormula,
  context: FormulaContext,
  /** Told which part of the formula a failure is about. */
  failed?: (node: FormulaNode) => void,
): EvaluationResult {
  const stack = [{ node: tree, run: steps(tree, source, context) }];
  const origins = new WeakMap<object, FormulaNode>();
  let value: FormulaValue = null;
  while (stack.length) {
    const frame = stack.at(-1);
    if (!frame) throw new Error('Evaluation stack is unexpectedly empty');
    const next = frame.run.next(value);
    if (!next.done) {
      stack.push({ node: next.value, run: steps(next.value, source, context) });
      continue;
    }
    if (isProblem(next.value)) {
      failed?.(frame.node);
      return { error: { ...next.value, position: frame.node.position } };
    }
    value = next.value;
    if (nonFinite(value) && !origins.has(value)) origins.set(value, frame.node);
    stack.pop();
  }
  if (nonFinite(value)) {
    const origin = origins.get(value) ?? tree;
    failed?.(origin);
    const reason =
      'The result is infinite or not a number. Check for a division by zero with if().';
    return { error: { reason, position: origin.position } };
  }
  return { value };
}
