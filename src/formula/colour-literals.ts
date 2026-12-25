// The colours written in a formula, and where a colour can be written. Read piece by piece like
// cursor-context.ts, so that a formula still being typed, which does not parse, keeps them.
import { readColorText, type ArgbColor } from './color-text';
import { lexemes, type Lexeme } from './cursor-context';
import { referenceEntries } from './function-reference';

export interface ColourLiteral {
  /** Where the opening quote is. */
  readonly from: number;
  /** After the closing quote. */
  readonly to: number;
  /** What stands between the quotes. */
  readonly written: string;
  readonly color: ArgbColor;
}

/** What the value at a place is to the formula. */
type Place = 'result' | 'colour argument' | 'operand' | 'compared' | 'input name' | 'format code';

const COMPARISONS = new Set(['=', '==', '!=', '<>', '<', '<=', '>', '>=']);
const WORD_OPERATORS = /^(and|or|not)$/i;

interface Read {
  readonly source: string;
  readonly all: readonly Lexeme[];
  /** For each lexeme, the index of the innermost "(" around it; -1 outside all. */
  readonly openAt: readonly number[];
  /** The index of a "("'s partner; an unclosed one has none. */
  readonly closeOf: ReadonlyMap<number, number>;
  readonly commas: ReadonlyMap<number, readonly number[]>;
}

const textOf = (source: string, lexeme: Lexeme | undefined): string | undefined =>
  lexeme && source.slice(lexeme.from, lexeme.to);

function read(source: string): Read {
  const all = lexemes(source);
  const open: number[] = [];
  const openAt: number[] = [];
  const closeOf = new Map<number, number>();
  const commas = new Map<number, number[]>();
  all.forEach((lexeme, index) => {
    const text = lexeme.kind === 'symbol' ? textOf(source, lexeme) : undefined;
    if (text === ')') {
      const partner = open.pop();
      if (partner !== undefined) closeOf.set(partner, index);
    }
    openAt.push(open.at(-1) ?? -1);
    if (text === '(') open.push(index);
    const around = open.at(-1);
    if (text === ',' && around !== undefined) {
      commas.set(around, [...(commas.get(around) ?? []), index]);
    }
  });
  return { source, all, openAt, closeOf, commas };
}

/** The lower-case name of the function whose "(" is at `open`; null for a plain parenthesis. */
function calledName({ source, all }: Read, open: number): string | null {
  const before = all[open - 1];
  const name = before?.kind === 'word' ? (textOf(source, before) ?? '') : '';
  return name === '' || WORD_OPERATORS.test(name) ? null : name.toLowerCase();
}

function takesColour(name: string, argument: number): boolean {
  const entry = referenceEntries.find((one) => one.form === 'call' && one.name === name);
  if (entry?.form !== 'call') return false;
  const found = entry.arguments[argument] ?? entry.arguments.findLast((one) => one.repeats);
  return found?.kind === 'colour';
}

/**
 * What the lexemes `first` to `last` are, going outwards for as long as they are what the
 * parentheses, `if` or `isnull` around them give.
 */
function placeOf(reading: Read, first: number, last: number): Place {
  const { source, all, openAt, closeOf, commas } = reading;
  const before = textOf(source, all[first - 1]);
  const after = textOf(source, all[last + 1]);
  if (COMPARISONS.has(before ?? '') || COMPARISONS.has(after ?? '')) return 'compared';
  const open = openAt[first] ?? -1;
  const name = open < 0 ? null : calledName(reading, open);
  const separators = commas.get(open) ?? [];
  const argument = separators.filter((comma) => comma < first).length;
  if (name === 'prop') return 'input name';
  if (name === 'format' && argument === 1) return 'format code';
  const whole =
    (before === undefined || ['(', ',', '?', ':'].includes(before)) &&
    (after === undefined || [')', ',', ':'].includes(after));
  if (!whole) return 'operand';
  if (open < 0) return 'result';
  const end = closeOf.get(open) ?? all.length - 1;
  if (name === null) return placeOf(reading, open, end);
  const passedOn =
    (name === 'if' && (argument === 1 || argument === 2)) ||
    (name === 'isnull' && separators.length === 1);
  if (passedOn) return placeOf(reading, open - 1, end);
  return takesColour(name, argument) ? 'colour argument' : 'operand';
}

function literalAt(reading: Read, index: number, colourSetting: boolean): ColourLiteral | null {
  const { source, all } = reading;
  const lexeme = all[index];
  if (lexeme?.kind !== 'text' || !lexeme.closed) return null;
  const { from, to } = lexeme;
  if (source.charAt(from) !== "'") return null;
  const written = source.slice(from + 1, to - 1);
  // A tab in quotes is an error to NCalc, although the colour reader would trim it.
  if (/\p{Cc}/u.test(written)) return null;
  const color = readColorText(written);
  // `sc#` colours are neither codes nor names.
  if (color === null || (!written.startsWith('#') && written.includes('#'))) return null;
  const place = placeOf(reading, index, index);
  const isColour = written.startsWith('#')
    ? place !== 'compared' && place !== 'input name' && place !== 'format code'
    : place === 'colour argument' || (place === 'result' && colourSetting);
  return isColour ? { from, to, written, color } : null;
}

/**
 * The texts of the formula that are colours, in order: `#…` wherever it is not compared, read as an
 * input's name or a format code; a colour's name only as the result of a colour setting or as a
 * colour argument.
 */
export function colourLiterals(source: string, colourSetting: boolean): ColourLiteral[] {
  const reading = read(source);
  return reading.all.flatMap((_, index) => literalAt(reading, index, colourSetting) ?? []);
}

/**
 * Whether a colour can be written over the offsets `from` to `to`: `expected` where one belongs,
 * `possible` where any value goes, null where none does.
 */
export function colourPlace(
  source: string,
  from: number,
  to: number,
  colourSetting: boolean,
): 'expected' | 'possible' | null {
  const reading = read(`${source.slice(0, from)}''${source.slice(to)}`);
  const index = reading.all.findIndex((lexeme) => lexeme.from === from);
  const value = reading.all[index];
  // Inside a text, a date or a name there is no lexeme of its own.
  if (value === undefined || value.to !== from + 2) return null;
  const neighbour = (lexeme: Lexeme | undefined) => textOf(reading.source, lexeme) ?? '';
  const before = reading.all[index - 1];
  const after = reading.all[index + 1];
  const joins = (lexeme: Lexeme) =>
    lexeme.kind === 'symbol' || WORD_OPERATORS.test(neighbour(lexeme));
  if (before !== undefined && (!joins(before) || neighbour(before) === ')')) return null;
  if (after !== undefined && (!joins(after) || neighbour(after) === '(')) return null;
  const place = placeOf(reading, index, index);
  if (place === 'input name' || place === 'format code') return null;
  const expected = place === 'colour argument' || (place === 'result' && colourSetting);
  return expected ? 'expected' : 'possible';
}

const hex = (value: number) => value.toString(16).padStart(2, '0');
const doubled = (pair: string) => pair.charAt(0) === pair.charAt(1);

/**
 * The colour `color` in the way the colour text `written` was written: as many digits, more only
 * when the colour needs them, and the same case. A name stays until another colour is chosen.
 */
export function recoloured(written: string, color: ArgbColor): string {
  const old = readColorText(written);
  const { a, r, g, b } = color;
  if (old !== null && old.a === a && old.r === r && old.g === g && old.b === b) return written;
  const opaque = a === 255;
  const rgb = [hex(r), hex(g), hex(b)];
  const argb = [hex(a), ...rgb];
  // The reader trims the spaces around a colour; they stay.
  const [, lead = '', body = '', trail = ''] = /^(\s*)(.*?)(\s*)$/su.exec(written) ?? [];
  const digits = body.startsWith('#') ? body.slice(1) : '';
  const length = digits === '' ? 6 : digits.length;
  let next: string;
  if (length <= 4) {
    const parts = length === 3 && opaque ? rgb : argb;
    if (parts.every(doubled)) next = parts.map((pair) => pair.charAt(0)).join('');
    else next = (length === 3 && opaque ? rgb : argb).join('');
  } else {
    next = (length === 6 && opaque ? rgb : argb).join('');
  }
  const lower = /[a-f]/.test(digits) && !/[A-F]/.test(digits);
  return `${lead}#${lower ? next : next.toUpperCase()}${trail}`;
}
