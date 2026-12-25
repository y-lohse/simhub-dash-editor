/** What something is found by. */
export interface Searchable {
  readonly name: string;
  /** A longer way of writing the name, searched once the query holds a dot. */
  readonly fullName: string;
  readonly summary: string;
  readonly searchWords: readonly string[];
}

export interface SearchIndexEntry<T> {
  readonly value: T;
  readonly name: string;
  readonly fullName: string;
  readonly summary: string;
  /** Where the summary's words begin in `summary`. */
  readonly wordStarts: ReadonlySet<number>;
  readonly searchWords: readonly string[];
}

/** Without case, accents, spaces or underscores, which stand for spaces in names. */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\p{M}\s_]/gu, '')
    .toLowerCase();
}

/** Prepared once, so that a search does no more than compare. */
export function searchIndex<T>(
  values: readonly T[],
  describe: (value: T) => Searchable,
): SearchIndexEntry<T>[] {
  return values.map((value) => {
    const { name, fullName, summary, searchWords } = describe(value);
    const wordStarts = new Set<number>();
    let folded = '';
    for (const word of summary.split(/[^\p{L}\p{N}]+/u)) {
      wordStarts.add(folded.length);
      folded += fold(word);
    }
    return {
      value,
      name: fold(name),
      fullName: fold(fullName),
      summary: folded,
      wordStarts,
      searchWords: searchWords.map(fold),
    };
  });
}

/** Shorter queries are one mistake away from too much to tell anything. */
const MIN_MISTAKE_IN_NAME = 3;
const MIN_MISTAKE_IN_PART = 4;

/** Whether one character added, left out, changed or swapped with its neighbour turns `a` into `b`. */
function withinOneMistake(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let at = 0;
  while (at < a.length && a[at] === b[at]) at++;
  const rest = (skipA: number, skipB: number) => a.slice(at + skipA) === b.slice(at + skipB);
  return (
    rest(1, 1) ||
    rest(1, 0) ||
    rest(0, 1) ||
    (a[at] === b[at + 1] && a[at + 1] === b[at] && rest(2, 2))
  );
}

/** Lists searched again and again are folded once. */
const foldedNames = new WeakMap<readonly string[], readonly string[]>();

/**
 * The one of `names` that `name` looks like a typing mistake of: written the same but for case,
 * spaces or underscores, else one mistake away. A different number is not a mistake.
 */
export function nearestName(name: string, names: readonly string[]): string | undefined {
  const query = fold(name);
  const last = (text: string) => text.slice(text.lastIndexOf('.') + 1);
  const letters = (text: string) => text.replace(/\d+/g, '0');
  let folded = foldedNames.get(names);
  if (!folded) foldedNames.set(names, (folded = names.map(fold)));
  const same = names.find((one, i) => one !== name && folded[i] === query);
  if (same !== undefined || last(query).length < MIN_MISTAKE_IN_NAME) return same;
  return names.find((_, i) => {
    const other = folded[i] ?? '';
    return (
      last(other).length >= MIN_MISTAKE_IN_NAME &&
      !(other !== query && letters(other) === letters(query)) &&
      withinOneMistake(query, other)
    );
  });
}

function mistypedName(name: string, query: string): boolean {
  if (query.length < MIN_MISTAKE_IN_NAME) return false;
  if (withinOneMistake(query, name)) return true;
  if (query.length < MIN_MISTAKE_IN_PART) return false;
  for (let from = 0; from < name.length; from++) {
    for (let length = query.length - 1; length <= query.length + 1; length++) {
      if (withinOneMistake(query, name.slice(from, from + length))) return true;
    }
  }
  return false;
}

/** How well an entry matches, the lowest best; undefined when it does not. */
function rank(
  entry: SearchIndexEntry<unknown>,
  query: string,
  words: readonly string[],
): number | undefined {
  const { name, summary, wordStarts, searchWords } = entry;
  const fullName = query.includes('.') ? entry.fullName : '';
  if (name === query || fullName === query) return 0;
  if (name.startsWith(query)) return 1;
  if (name.includes(query) || fullName.includes(query)) return 2;
  let at = summary.indexOf(query);
  if (at >= 0) {
    for (; at >= 0; at = summary.indexOf(query, at + 1)) if (wordStarts.has(at)) return 3;
    return 4;
  }
  if (searchWords.some((word) => word.startsWith(query))) return 5;
  // Several words, found apart: "lap best".
  const everywhere = (word: string) =>
    name.includes(word) ||
    entry.fullName.includes(word) ||
    summary.includes(word) ||
    searchWords.some((one) => one.startsWith(word));
  if (words.length > 1 && words.every(everywhere)) return 6;
  return mistypedName(name, query) ? 7 : undefined;
}

/**
 * The values matching `query`, best first: by name, then summary, then search words, then a name
 * with one typing mistake. Equal matches keep the shorter name first among names, else their order.
 */
export function search<T>(index: readonly SearchIndexEntry<T>[], query: string): T[] {
  const folded = fold(query);
  if (folded === '') return [];
  const words = query.split(/\s+/).map(fold).filter(Boolean);
  return index
    .flatMap((entry) => {
      const found = rank(entry, folded, words);
      return found === undefined
        ? []
        : [{ value: entry.value, rank: found, length: found <= 2 ? entry.name.length : 0 }];
    })
    .sort((a, b) => a.rank - b.rank || a.length - b.length)
    .map(({ value }) => value);
}
