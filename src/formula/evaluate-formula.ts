import { toBoolean } from './conversions';
import { parseDateTicks } from './dates';
import {
  acceptsArgumentCount,
  describeArgumentCounts,
  findFormulaFunction,
  type FormulaSteps,
} from './function-table';
import type { FormulaContext } from './formula-context';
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
  if (!entry) return problem(`Unknown function: ${node.name}`);
  if (!acceptsArgumentCount(entry.counts, node.args.length)) {
    return problem(
      `Wrong argument count for ${node.name}: expected ${describeArgumentCounts(entry.counts)}, got ${String(node.args.length)}`,
    );
  }
  if (!entry.implementation) return problem(`not supported yet: ${node.name}`);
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

function* binary(node: Extract<FormulaNode, { kind: 'binary' }>): FormulaSteps<ComputedValue> {
  const { operator } = node;
  const left = yield node.left;
  if (operator === 'and' || operator === 'or') {
    const condition = toBoolean(left);
    if (condition === undefined) return problem('Left operand cannot be converted to Boolean');
    if (condition === (operator === 'or')) return condition;
    return toBoolean(yield node.right) ?? problem('Right operand cannot be converted to Boolean');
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
        ? problem('Invalid invariant DateTime literal')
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
      if (condition === undefined) return problem('Condition cannot be converted to Boolean');
      return yield condition ? node.whenTrue : node.whenFalse;
    }
    case 'unary': {
      const operand = yield node.operand;
      switch (node.operator) {
        case '-':
          return arithmetic('-', int32(0), operand);
        case '!': {
          const value = toBoolean(operand);
          return value === undefined ? problem('Operand cannot be converted to Boolean') : !value;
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
): EvaluationResult {
  const stack = [{ node: tree, run: steps(tree, source, context) }];
  const origins = new WeakMap<object, number>();
  let value: FormulaValue = null;
  while (stack.length) {
    const frame = stack.at(-1);
    if (!frame) throw new Error('Evaluation stack is unexpectedly empty');
    const next = frame.run.next(value);
    if (!next.done) {
      stack.push({ node: next.value, run: steps(next.value, source, context) });
      continue;
    }
    if (isProblem(next.value)) return { error: { ...next.value, position: frame.node.position } };
    value = next.value;
    if (nonFinite(value) && !origins.has(value)) origins.set(value, frame.node.position);
    stack.pop();
  }
  if (nonFinite(value))
    return {
      error: { reason: 'Result is infinite or NaN', position: origins.get(value) ?? tree.position },
    };
  return { value };
}
