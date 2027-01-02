import {
  referenceEntries,
  referenceGroups,
  type ReferenceEntry,
} from '../formula/function-reference';
import { nearestName, search, searchIndex } from '../formula/reference-search';
import { standardInputs } from '../formula/standard-inputs';
import { isBindable } from './formula-target';
import { FILE_SETTINGS, SCREEN_SETTINGS } from './screen-setting-table';
import { SETTINGS, settingType } from './setting-table';

interface SettingRow {
  /** The item type, or what else has the setting. */
  readonly kind: string;
  readonly key: string;
  readonly label: string;
  readonly set: string | null;
  readonly bindable: boolean;
  readonly type: (details: boolean) => string;
}

const settings: readonly SettingRow[] = [
  ...SETTINGS.flatMap((setting) =>
    setting.kinds.map((kind) => ({
      ...setting,
      kind,
      bindable: isBindable(kind, setting.key),
      type: (details: boolean) => settingType(setting, details),
    })),
  ),
  ...SCREEN_SETTINGS.map((setting) => ({
    ...setting,
    kind: 'Screen',
    set: null,
    bindable: setting.control === 'formula',
    type: (details: boolean) =>
      setting.control === 'formula' ? 'formula only' : settingType(setting, details),
  })),
  ...FILE_SETTINGS.map((setting) => ({
    ...setting,
    kind: 'File',
    set: null,
    bindable: false,
    type: (details: boolean) => settingType(setting, details),
  })),
];

function formulaLine(entry: ReferenceEntry, details: boolean): string {
  const summary = details ? entry.summary : entry.summary.replace(/\. .*/, '.');
  switch (entry.form) {
    case 'call': {
      const args = entry.arguments.map((arg) => {
        const name = `${arg.name}${arg.repeats ? '...' : ''}${arg.optional ? '?' : ''}`;
        if (details) return `${name}: ${arg.kind} (${arg.meaning})`;
        const unit = /\b(milliseconds|radians|degrees|bytes|characters)\b/.exec(arg.meaning)?.[0];
        if (unit) return `${name} in ${unit}`;
        return arg.name === 'percent' ? `${name} (0–100)` : name;
      });
      return `${entry.name}(${args.join(', ')}) — ${summary}`;
    }
    case 'operator':
      return `${entry.written} [${entry.spellings.join(', ')}] — ${summary}`;
    case 'value':
      return `${entry.name}: ${entry.written} — ${summary}`;
    case 'format code':
      return `${entry.name} — ${summary}`;
  }
}

const formulaIndex = searchIndex(referenceEntries, (entry) => ({
  ...entry,
  fullName: entry.name,
  searchWords: [
    ...entry.searchWords,
    entry.group,
    ...('spellings' in entry ? entry.spellings : []),
  ],
}));
const inputIndex = searchIndex(standardInputs, (input) => ({
  ...input,
  summary: input.description,
  searchWords: [],
}));
const settingIndex = searchIndex(settings, ({ kind, key, label, set }) => ({
  name: key,
  fullName: `${kind}.${key}`,
  summary: label,
  searchWords: [kind, set ?? ''],
}));

export function simdashReference(
  words: string[],
): { error: string } | ReturnType<typeof renderReference> {
  const query = words.join(' ').trim();
  if (!query) return renderReference(referenceEntries, standardInputs, settings, false);
  const formulas = search(formulaIndex, query);
  const inputs = search(inputIndex, query);
  const matches = search(settingIndex, query);

  if (!formulas.length && !inputs.length) {
    const kind = settings.find(
      ({ kind }) =>
        query.toLowerCase().startsWith(kind.toLowerCase() + ' ') ||
        query.toLowerCase().startsWith(kind.toLowerCase() + '.'),
    )?.kind;
    const key = kind ? query.slice(kind.length + 1).trim() : query;
    const candidates = kind ? settings.filter((row) => row.kind === kind) : settings;
    const near = nearestName(
      key,
      candidates.map((row) => row.key),
    );
    if (
      near &&
      near.toLowerCase() !== key.toLowerCase() &&
      !matches.some((row) => row.key.toLowerCase().includes(key.toLowerCase()))
    ) {
      return { error: `Unknown setting: ${query}. Did you mean ${near}?` };
    }
    if (!matches.length) return { error: `No reference matches: ${query}.` };
  }

  return renderReference(formulas, inputs, matches, true);
}

function renderReference(
  formulas: typeof referenceEntries,
  inputs: typeof standardInputs,
  matches: typeof settings,
  details: boolean,
) {
  const entries = formulas.map((value) => {
    const entry: Omit<ReferenceEntry, 'searchWords'> & { searchWords?: readonly string[] } = {
      ...value,
    };
    delete entry.searchWords;
    return entry;
  });
  const data = {
    entries,
    inputs: inputs.map(({ name, fullName, type, description, status }) => ({
      name,
      fullName,
      type,
      description,
      status,
    })),
    settings: matches.map(({ kind, key, type, bindable }) => ({
      kind,
      key,
      type: type(details),
      bindable,
    })),
  };
  const lines: string[] = [];
  if (formulas.some((entry) => entry.form === 'call')) {
    lines.push('## Functions (? optional, ... repeatable)');
  }
  for (const group of referenceGroups) {
    const members = formulas.filter((entry) => entry.group === group);
    if (members.length)
      lines.push(`## ${group}`, ...members.map((entry) => formulaLine(entry, details)));
  }
  if (inputs.length) {
    lines.push('## Inputs (assumed)');
    for (const input of inputs) {
      const name = input.name.includes('.') ? input.fullName : input.name;
      lines.push(
        `[${name}] ${input.type}${details ? ` — ${input.description} (${input.fullName})` : ''}`,
      );
    }
  }
  if (matches.length) {
    lines.push('## Settings (* takes a formula; unmarked does not)');
    for (const kind of new Set(data.settings.map((row) => row.kind))) {
      lines.push(`### ${kind}`);
      for (const row of data.settings) {
        if (row.kind === kind) lines.push(`${row.key}${row.bindable ? '*' : ''} ${row.type}`);
      }
    }
  }
  return { data, text: lines.join('\n') };
}
