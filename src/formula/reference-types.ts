export const referenceGroups = [
  'Maths',
  'Text and time',
  'Colours',
  'Leaderboard',
  'Over time',
  'Dashboard',
  'Hardware and system',
  'Operators and conditions',
  'Writing values',
  'Format codes',
] as const;

export type ReferenceGroup = (typeof referenceGroups)[number];

export type ReferenceValueKind =
  'number' | 'whole number' | 'text' | 'true or false' | 'colour' | 'duration' | 'any value';

export interface ReferenceArgument {
  readonly name: string;
  readonly meaning: string;
  readonly kind: ReferenceValueKind;
  readonly optional: boolean;
  /** Set on a last argument that can be given any number of times. */
  readonly repeats?: true;
}

export type FormatTarget = 'number' | 'duration' | 'date';

interface Described {
  readonly name: string;
  readonly group: ReferenceGroup;
  readonly summary: string;
  /** Extra words to find the entry by; not shown. */
  readonly searchWords: readonly string[];
}

/** Written as `name(arguments)`. */
export interface CallEntry extends Described {
  readonly form: 'call';
  readonly arguments: readonly ReferenceArgument[];
}

export interface OperatorEntry extends Described {
  readonly form: 'operator';
  readonly written: string;
  /** Every way of spelling the operator. */
  readonly spellings: readonly string[];
  readonly operands: 1 | 2 | 3;
}

/** A way of writing a value or reading an input. */
export interface ValueEntry extends Described {
  readonly form: 'value';
  readonly written: string;
}

export interface FormatCodeEntry extends Described {
  readonly form: 'format code';
  readonly written: string;
  readonly codes: readonly string[];
  readonly formats: readonly FormatTarget[];
  /** True for a code that is the whole pattern, false for a part of a longer one. */
  readonly alone: boolean;
}

export type ReferenceEntry = CallEntry | OperatorEntry | ValueEntry | FormatCodeEntry;

export function required(
  name: string,
  kind: ReferenceValueKind,
  meaning: string,
): ReferenceArgument {
  return { name, kind, meaning, optional: false };
}

export function optional(
  name: string,
  kind: ReferenceValueKind,
  meaning: string,
): ReferenceArgument {
  return { name, kind, meaning, optional: true };
}

/** `words` is a space-separated list of search words. */
export function call(
  group: ReferenceGroup,
  name: string,
  args: readonly ReferenceArgument[],
  summary: string,
  words: string,
): CallEntry {
  return { form: 'call', group, name, arguments: args, summary, searchWords: words.split(' ') };
}
