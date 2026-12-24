// What the formula editor offers to write at the cursor, and what a call's position expects.
import { completionContext, type CompletionContext } from '../formula/cursor-context';
import type { CallEntry, ReferenceArgument } from '../formula/function-reference';
import { search, type SearchIndexEntry } from '../formula/reference-search';
import {
  insertionOf,
  itemSummary,
  referenceIndex,
  type Insertion,
  type ReferenceItem,
} from './reference-items';

export interface Suggestion {
  readonly label: string;
  readonly detail: string;
  /** Written over the offsets `from` to `to`. */
  readonly insertion: Insertion;
  readonly from: number;
  readonly to: number;
  /** Where plain text leaves the cursor, from `from`; null for after it. */
  readonly cursor: number | null;
}

export interface Suggestions {
  /** The range of what is being written. */
  readonly from: number;
  readonly to: number;
  readonly options: readonly Suggestion[];
}

export type Suggest = (
  source: string,
  position: number,
  explicit: boolean,
  /** Full names of the inputs the dashboard reads; they come first. */
  used: ReadonlySet<string>,
) => Suggestions | null;

/** Words that are complete as typed: Enter and Tab after them stay their own. */
const COMPLETE_WORDS = /^(true|false|and|or|not)$/i;

/** `true` and `false` are offered by themselves, with what the reference says about both. */
function booleans(items: readonly ReferenceItem[]): ReferenceItem[] {
  const both = items.find((item) => item.kind === 'entry' && item.name === 'True and false');
  if (both?.kind !== 'entry') return [];
  return ['true', 'false'].map((name) => ({
    kind: 'entry',
    key: `entry:${name}`,
    name,
    entry: { ...both.entry, name },
  }));
}

function detailOf(item: ReferenceItem): string {
  return itemSummary(item).replaceAll('`', '');
}

/** The end of what a suggestion replaces: what follows the cursor stays unless it is its own. */
function replacedTo(written: string, start: number, position: number, name: string): number {
  const whole = written.trimEnd();
  return name.toLowerCase().startsWith(whole.toLowerCase())
    ? Math.max(position, start + whole.length)
    : position;
}

function inputSuggestions(
  index: readonly SearchIndexEntry<ReferenceItem>[],
  source: string,
  position: number,
  context: CompletionContext,
  used: ReadonlySet<string>,
): Suggestion[] {
  const variable = /^variable\./i.exec(context.typed)?.[0];
  const query = context.typed.slice(variable?.length ?? 0);
  const listed =
    variable === undefined ? index : index.filter(({ value }) => value.kind === 'variable');
  const isUsed = (item: ReferenceItem) => item.kind === 'input' && used.has(item.input.fullName);
  let found: ReferenceItem[];
  if (query.trim() === '') {
    const all = listed.map(({ value }) => value);
    found = [
      ...all.filter((item) => item.kind === 'variable'),
      ...all.filter((item) => item.kind !== 'variable'),
    ];
  } else {
    found = search(listed, query);
  }
  return [...found.filter(isUsed), ...found.filter((item) => !isUsed(item))].flatMap((item) => {
    const short = insertionOf(item);
    if (short === null) return [];
    // A full name being written stays one.
    const full =
      item.kind === 'input' &&
      query.includes('.') &&
      item.input.fullName.toLowerCase().includes(query.toLowerCase());
    const insertion: Insertion = full ? { kind: 'text', text: `[${item.input.fullName}]` } : short;
    const name = insertion.text.slice(1, -1);
    const to = context.closed
      ? context.end
      : replacedTo(source.slice(context.from + 1, context.end), context.from + 1, position, name);
    return [
      { label: name, detail: detailOf(item), insertion, from: context.from, to, cursor: null },
    ];
  });
}

function nameSuggestions(
  index: readonly SearchIndexEntry<ReferenceItem>[],
  source: string,
  position: number,
  context: CompletionContext,
): Suggestion[] {
  const found =
    context.typed === '' ? index.map(({ value }) => value) : search(index, context.typed);
  return found.flatMap((item) => {
    if (item.kind !== 'entry') return [];
    const call = item.entry.form === 'call';
    const written = source.slice(context.from, context.end);
    const to = replacedTo(written, context.from, position, item.name);
    // Parentheses already there are kept, and the cursor goes inside them.
    const parenthesis = call ? /^[ \t]*\(/.exec(source.slice(to))?.[0] : undefined;
    const name: Insertion = { kind: 'text', text: item.name };
    const insertion = call && parenthesis === undefined ? (insertionOf(item) ?? name) : name;
    let cursor: number | null = null;
    if (parenthesis !== undefined) cursor = item.name.length + parenthesis.length;
    else if (insertion.kind === 'text' && insertion.text.endsWith('()')) {
      cursor = insertion.text.length - 1;
    }
    return [
      { label: item.name, detail: detailOf(item), insertion, from: context.from, to, cursor },
    ];
  });
}

/** Prepares the search of `items` once; see `search` for the order of what matches. */
export function suggester(items: readonly ReferenceItem[]): Suggest {
  const inputs = referenceIndex(items.filter((item) => item.kind !== 'entry'));
  const names = referenceIndex([
    ...items.filter((item) => item.kind === 'entry' && item.entry.form === 'call'),
    ...booleans(items),
  ]);
  return (source, position, explicit, used) => {
    const context = completionContext(source, position, explicit);
    if (context === null) return null;
    if (context.kind === 'name' && !explicit && COMPLETE_WORDS.test(context.typed)) return null;
    const options =
      context.kind === 'input'
        ? inputSuggestions(inputs, source, position, context, used)
        : nameSuggestions(names, source, position, context);
    const to = Math.max(position, context.closed ? context.end : position);
    return options.length === 0 ? null : { from: context.from, to, options };
  };
}

export interface ExpectedArgument {
  readonly entry: CallEntry;
  /** Which of the entry's arguments; null past the last. */
  readonly index: number | null;
  readonly argument: ReferenceArgument | null;
}

/** What the position `position` (from 0) of a call of `name` takes; null for an unknown function. */
export function expectedArgument(
  items: readonly ReferenceItem[],
  name: string,
  position: number,
): ExpectedArgument | null {
  const lower = name.toLowerCase();
  for (const item of items) {
    if (item.kind !== 'entry' || item.entry.form !== 'call') continue;
    const { entry } = item;
    if (entry.name.toLowerCase() !== lower) continue;
    const last = entry.arguments.length - 1;
    let index: number | null = position;
    if (position > last) index = entry.arguments[last]?.repeats === true ? last : null;
    return { entry, index, argument: index === null ? null : (entry.arguments[index] ?? null) };
  }
  return null;
}
