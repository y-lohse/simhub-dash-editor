import { sampleColorRamp } from './color-ramp';
import { readColorText } from './color-text';
import { toDouble } from './conversions';
import type { FormulaFunction } from './function-table';
import { problem } from './values';

export const colorRampFunction: FormulaFunction = function* ({ arg, args, name }) {
  const three = args.length === 7;
  const firstColor = three ? 4 : 3;
  const numbers: number[] = [];
  for (let i = 0; i < firstColor; i++) {
    const number = toDouble(yield* arg(i));
    if (number === undefined || !Number.isFinite(number))
      return problem(`${name}: argument ${String(i + 1)} must convert to a finite number`);
    numbers.push(number);
  }

  const colors = [];
  for (let i = firstColor; i < args.length; i++) {
    const text = yield* arg(i);
    const color = typeof text === 'string' ? readColorText(text) : null;
    if (!color) return problem(`${name}: argument ${String(i + 1)} must be valid colour text`);
    colors.push(color);
  }

  const [value, min, midOrMax, max] = numbers;
  const [c1, c2, c3] = colors;
  if (value === undefined || min === undefined || midOrMax === undefined || !c1 || !c2)
    throw new Error('Colour ramp dispatch requires at least two stops');
  const start = { value: min, color: c1 };
  const second = { value: midOrMax, color: c2 };
  const color =
    max === undefined || !c3
      ? sampleColorRamp(value, [start, second])
      : sampleColorRamp(value, [start, second, { value: max, color: c3 }]);
  if (!color) return problem(`${name}: middle bound must lie between the endpoints`);
  return `#${[color.a, color.r, color.g, color.b].map((c) => c.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
};
