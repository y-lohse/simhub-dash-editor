import {
  referenceEntries,
  referenceGroups,
  type CallEntry,
  type FormatTarget,
  type ReferenceEntry,
} from '../formula/function-reference';
import { normaliseInputName } from '../formula/inputs';
import { searchIndex, type Searchable } from '../formula/reference-search';
import { standardInputs, type StandardInput } from '../formula/standard-inputs';
import type { DashboardVariable } from '../model/dashboard';
import type { FormulaName } from './formula-tokens';
import { inputLabel } from './input-groups';

/** Something the reference lists. */
export type ReferenceItem = { readonly key: string; readonly name: string } & (
  | { readonly kind: 'entry'; readonly entry: ReferenceEntry }
  | { readonly kind: 'input'; readonly input: StandardInput }
  | { readonly kind: 'variable'; readonly expression: string }
);

/** What goes into a formula: plain text, or a CodeMirror snippet with placeholders. */
export interface Insertion {
  readonly kind: 'text' | 'snippet';
  readonly text: string;
}

const builtIn: readonly ReferenceItem[] = [
  ...referenceEntries.map((entry): ReferenceItem => ({
    kind: 'entry',
    key: `entry:${entry.name}`,
    name: entry.name,
    entry,
  })),
  ...standardInputs.map((input): ReferenceItem => ({
    kind: 'input',
    key: `input:${input.fullName}`,
    name: inputLabel(input.fullName),
    input,
  })),
];

/** The reference, then the variables a formula of the file holding `variables` can read. */
export function referenceItems(variables: readonly DashboardVariable[]): ReferenceItem[] {
  const named = new Map<string, ReferenceItem>();
  for (const { VariableName: name, ValueExpression } of variables) {
    // A read takes the first of a name, whatever its case.
    if (name === undefined || name === '' || named.has(name.toLowerCase())) continue;
    named.set(name.toLowerCase(), {
      kind: 'variable',
      key: `variable:${name.toLowerCase()}`,
      name,
      expression: ValueExpression?.Expression ?? '',
    });
  }
  return [...builtIn, ...named.values()];
}

export function itemSummary(item: ReferenceItem): string {
  switch (item.kind) {
    case 'entry':
      return item.entry.summary;
    case 'input':
      return item.input.description;
    case 'variable':
      return 'Dashboard variable';
  }
}

/** The format codes for one kind of value, all of them for null. */
export function formatCodeItems(
  items: readonly ReferenceItem[],
  of: FormatTarget | null,
): ReferenceItem[] {
  return items.filter(
    (item) =>
      item.kind === 'entry' &&
      item.entry.form === 'format code' &&
      (of === null || item.entry.formats.includes(of)),
  );
}

function searchable(item: ReferenceItem): Searchable {
  return {
    name: item.name,
    fullName: item.kind === 'input' ? item.input.fullName : item.name,
    // Every variable has the same summary, which would say nothing about it.
    summary: item.kind === 'variable' ? '' : itemSummary(item),
    searchWords:
      item.kind === 'entry'
        ? item.entry.searchWords
        : item.kind === 'variable'
          ? ['variable', 'dashboard']
          : [],
  };
}

export const referenceIndex = (items: readonly ReferenceItem[]) => searchIndex(items, searchable);

export interface ReferenceItemGroup {
  readonly name: string;
  readonly items: readonly ReferenceItem[];
}

const VARIABLES = 'Dashboard variables';
const GAME_DATA = 'Inputs: game data';
const OTHER_INPUTS = 'Inputs: other SimHub data';

function groupOf(item: ReferenceItem): string {
  if (item.kind === 'entry') return item.entry.group;
  if (item.kind === 'variable') return VARIABLES;
  return item.name === item.input.fullName ? OTHER_INPUTS : GAME_DATA;
}

/** The items by purpose, for browsing; groups without items are left out. */
export function groupReferenceItems(items: readonly ReferenceItem[]): ReferenceItemGroup[] {
  return [VARIABLES, ...referenceGroups, GAME_DATA, OTHER_INPUTS]
    .map((name) => ({ name, items: items.filter((item) => groupOf(item) === name) }))
    .filter((group) => group.items.length > 0);
}

/** `name(required, arguments)`, then where Tab leads after them. Optional ones are left out. */
function callInsertion({ name, arguments: args }: CallEntry): Insertion {
  const fields = args
    .filter((argument) => !argument.optional)
    .map((argument, i) => `\${${String(i + 1)}:${argument.name}}`);
  return fields.length === 0
    ? { kind: 'text', text: `${name}()` }
    : { kind: 'snippet', text: `${name}(${fields.join(', ')})\${0}` };
}

/** The ways of writing a value that have one form to fill in. */
const VALUE_SNIPPETS: ReadonlyMap<string, string> = new Map([
  ['Text', "'${1:text}'"],
  ['Colours', "'${1:#RRGGBB}'"],
  ['Colours with decimals', "'sc#${1:R},${2:G},${3:B}'${0}"],
  ['Dates', '#${1:12/31/2026 14:30:00}#'],
  ['Inputs', '[${1:Name}]'],
  ['Variables', '[variable.${1:Name}]'],
  ['Parentheses', '(${1:a})${0}'],
]);

// A stop after the last of several fields lets Shift+Tab lead back from it.
const OPERATOR_SNIPPETS = {
  1: (written: string) => written.replace(/a$/, '${1:a}'),
  2: (written: string) => written.replace(/^a(.*)b$/, '${1:a}$1${2:b}${0}'),
  3: () => '${1:condition} ? ${2:a} : ${3:b}${0}',
};

/**
 * What inserting the item writes; null when there is nothing sensible: a format code belongs
 * inside a pattern, and some ways of writing values have no one form.
 */
export function insertionOf(item: ReferenceItem): Insertion | null {
  if (item.kind !== 'entry') {
    const name =
      item.kind === 'variable'
        ? `variable.${item.name}`
        : // A short name with a dot would be read as a full one.
          item.name.includes('.')
          ? item.input.fullName
          : item.name;
    // Nothing closes a bracketed name but the first `]`.
    return name.includes(']') ? null : { kind: 'text', text: `[${name}]` };
  }
  const { entry } = item;
  switch (entry.form) {
    case 'call':
      return callInsertion(entry);
    case 'operator':
      return { kind: 'snippet', text: OPERATOR_SNIPPETS[entry.operands](entry.written) };
    case 'value': {
      const text = VALUE_SNIPPETS.get(entry.name);
      return text === undefined ? null : { kind: 'snippet', text };
    }
    case 'format code':
      return null;
  }
}

/** The entry of a name written in a formula; undefined when the reference has none. */
export function findReferenceItem(
  items: readonly ReferenceItem[],
  { kind, name }: FormulaName,
): ReferenceItem | undefined {
  const lower = name.toLowerCase();
  return items.find((item) => {
    if (kind === 'input') {
      if (lower.startsWith('variable.')) {
        return item.kind === 'variable' && `variable.${item.name.toLowerCase()}` === lower;
      }
      return item.kind === 'input' && item.input.fullName === normaliseInputName(name);
    }
    if (item.kind !== 'entry') return false;
    const { entry } = item;
    if (kind === 'function') return entry.form === 'call' && entry.name.toLowerCase() === lower;
    if (kind === 'boolean') return entry.name === 'True and false';
    return entry.form === 'operator' && entry.spellings.includes(lower);
  });
}
