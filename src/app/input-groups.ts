import type { InputUse } from '../model/input-finder';

export type InputGroupName =
  'Game data' | 'SimHub computed values' | 'Other plugins and raw game data' | 'Unknown type';

export interface InputGroup {
  readonly name: InputGroupName;
  readonly inputs: readonly InputUse[];
}

const GROUP_ORDER: readonly InputGroupName[] = [
  'Game data',
  'SimHub computed values',
  'Other plugins and raw game data',
  'Unknown type',
];

const GAME_DATA = 'DataCorePlugin.GameData.';
const SIMHUB_PREFIXES = ['DataCorePlugin.', 'PersistantTrackerPlugin.'];

/**
 * Sorts inputs into the panel's groups, in panel order, leaving out empty groups. Inputs of other
 * plugins are never in the standard input list, so their type is always unknown; "Unknown type"
 * holds the inputs named like SimHub's own but missing from that list (often a misspelling).
 */
export function groupInputs(inputs: readonly InputUse[]): InputGroup[] {
  const groups = new Map<InputGroupName, InputUse[]>();
  for (const input of inputs) {
    const name = groupOf(input);
    groups.set(name, [...(groups.get(name) ?? []), input]);
  }
  return GROUP_ORDER.flatMap((name) => {
    const members = groups.get(name);
    return members === undefined ? [] : [{ name, inputs: members }];
  });
}

function groupOf({ name, type }: InputUse): InputGroupName {
  if (!SIMHUB_PREFIXES.some((prefix) => name.startsWith(prefix))) {
    return 'Other plugins and raw game data';
  }
  if (type === 'unknown') return 'Unknown type';
  return name.startsWith(GAME_DATA) ? 'Game data' : 'SimHub computed values';
}

/** The name shown in the panel: game data without its `DataCorePlugin.GameData.` prefix. */
export function inputLabel(name: string): string {
  return name.startsWith(GAME_DATA) ? name.slice(GAME_DATA.length) : name;
}
