import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { applyChanges } from '../../src/app/change-dashboard';
import type { LoadedDashboard } from '../../src/app/editor-file';
import { findingLine } from '../../src/live/check-dashboard';
import { fields, type Refusal } from '../../src/model/change-data';
import { newFindings } from './command-findings';
import { readSnapshot, type Snapshot } from './command-snapshot';

const runExample = `run <dashboard> <file|->
Example: simdash run "Race Dash" changes.json --dry-run
changes.json (or pipe this array to simdash run "Race Dash" - --dry-run):
[
  {"op":"create","name":"Race Dash","width":1280,"height":720},
  {"op":"addScreen","name":"Pits"},
  {"op":"addVariable","name":"Speed","formula":"round([SpeedKmh], 0)"},
  {"op":"addItem","screen":"Main","kind":"TextItem","name":"Speed readout","left":40,"top":80},
  {"op":"set","item":"Speed readout","setting":"Text","formula":"[variable.Speed]"},
  {"op":"align","items":["Speed readout"],"alignment":"centre"}
]
Omit create for an existing dashboard. Resources are relative to the JSON file (stdin: current directory). See docs/simdash.md for every operation.`;

export const changeHelp = new Map([
  ['run', runExample],
  [
    'add',
    'add <dashboard> <kind> [--name NAME]\nExample: simdash add Dash TextItem --name Speed --dry-run',
  ],
  [
    'set',
    `set <dashboard> <item> <setting> <JSON-value> | --formula <NCalc>\nExample: simdash set Dash Speed FontSize 64 --dry-run\nExample: simdash set Dash Speed Text --formula "[SpeedKmh]" --dry-run`,
  ],
  [
    'move',
    'move <dashboard> <item> <left> <top>\nExample: simdash move Dash Speed 40 80 --dry-run',
  ],
  ['delete', 'delete <dashboard> <item>...\nExample: simdash delete Dash Speed Gear --dry-run'],
]);

export type Writer = (
  snapshot: Snapshot,
  after: LoadedDashboard,
) => Promise<{ backup: string | null } | Refusal>;

function parse(text: string, label: string): unknown {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(
      `Invalid JSON in ${label}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

function resourcesFor(
  changes: readonly unknown[],
  base: string,
): { resources: Map<string, Uint8Array> } | Refusal {
  const resources = new Map<string, Uint8Array>();
  for (const [index, change] of changes.entries()) {
    if (!fields(change) || (change.op !== 'addPicture' && change.op !== 'addFont')) continue;
    const { file } = change;
    if (typeof file !== 'string' || !file.trim() || resources.has(file)) continue;
    try {
      if (isAbsolute(file)) throw new Error('Use a relative resource path.');
      const path = realpathSync(resolve(base, file));
      const local = relative(realpathSync(base), path);
      if (
        isAbsolute(local) ||
        local === '..' ||
        local.startsWith(`..${sep}`) ||
        !statSync(path).isFile()
      ) {
        throw new Error('Choose a regular file inside the changes directory.');
      }
      resources.set(file, new Uint8Array(readFileSync(path)));
    } catch (error) {
      return {
        error: `Change ${String(index + 1)}: cannot read resource "${file}": ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }
  return { resources };
}

function request(
  name: string,
  args: string[],
  options: { screen?: string; widget?: string; name?: string; formula?: string },
) {
  const [first, second, third] = args;
  if (!first) return undefined;
  if (name === 'run') {
    if (args.length !== 1) return undefined;
    const stdin = first === '-';
    const text = readFileSync(stdin ? 0 : first, 'utf8');
    return {
      changes: parse(text, stdin ? 'stdin' : first),
      base: stdin ? process.cwd() : dirname(resolve(first)),
    };
  }
  const target = { screen: options.screen, widget: options.widget };
  const base = process.cwd();
  if (name === 'add' && args.length === 1)
    return { base, changes: [{ op: 'addItem', ...target, kind: first, name: options.name }] };
  if (name === 'delete') return { base, changes: [{ op: 'deleteItems', ...target, items: args }] };
  const set = { op: 'set', ...target, item: first };
  if (name === 'move' && args.length === 3 && second && third)
    return {
      base,
      changes: [
        { ...set, setting: 'Left', value: parse(second, 'left') },
        { ...set, setting: 'Top', value: parse(third, 'top') },
      ],
    };
  if (name !== 'set' || !second) return undefined;
  if (args.length === 2 && options.formula !== undefined)
    return { base, changes: [{ ...set, setting: second, formula: options.formula }] };
  if (args.length === 3 && third !== undefined && options.formula === undefined)
    return { base, changes: [{ ...set, setting: second, value: parse(third, 'value') }] };
  return undefined;
}

export async function changeCommand(
  name: string,
  args: string[],
  description: string,
  write?: Writer,
) {
  const usage = `Usage: simdash ${description}\n${name === 'run' ? '' : 'Select with --screen NAME|INDEX and --widget FILE.\n'}--dry-run previews without writing. --allow-errors permits formula errors only. --json gives structured output.`;
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      json: { type: 'boolean' },
      'dry-run': { type: 'boolean' },
      'allow-errors': { type: 'boolean' },
      screen: { type: 'string' },
      widget: { type: 'string' },
      name: { type: 'string' },
      formula: { type: 'string' },
    },
  });
  if (values.help) return { data: usage, text: usage };
  if (
    (name === 'run' && (values.screen !== undefined || values.widget !== undefined)) ||
    (name !== 'add' && values.name !== undefined) ||
    (name !== 'set' && values.formula !== undefined)
  )
    return { error: usage };
  const [source, ...rest] = positionals;
  if (!source) return { error: usage };
  const input = request(name, rest, values);
  if (!input) return { error: usage };
  const { changes, base } = input;
  if (!Array.isArray(changes) || !changes.length)
    return { error: 'Expected a non-empty JSON array of changes.' };
  const loaded = resourcesFor(changes, base);
  if ('error' in loaded) return loaded;
  const snapshot = readSnapshot(resolve(source));
  if ('error' in snapshot) return snapshot;
  const { before } = snapshot;
  const after = applyChanges(before, changes, {
    resources: loaded.resources,
    allowErrors: values['allow-errors'],
  });
  if ('error' in after) return after;
  const findings = newFindings(before?.dashboardPackage ?? null, after.dashboardPackage);
  const warnings = after.warnings.slice(before?.warnings.length ?? 0);
  const dryRun = values['dry-run'] ?? false;
  let backup: string | null = null;
  if (!dryRun) {
    if (!write)
      return {
        error: 'Writing is not enabled. Use --dry-run to preview changes. No files were written.',
      };
    const saved = await write(snapshot, after);
    if ('error' in saved) return saved;
    backup = saved.backup;
  }
  const operations = new Map<string, number>();
  for (const entry of changes) {
    if (fields(entry) && typeof entry.op === 'string')
      operations.set(entry.op, (operations.get(entry.op) ?? 0) + 1);
  }
  const summary = [...operations].map(([op, count]) => `${op} × ${String(count)}`).join(', ');
  const text = [
    `${dryRun ? 'Dry run' : 'Applied'}: ${String(changes.length)} change${changes.length === 1 ? '' : 's'} (${summary}).`,
    ...(backup ? [`Backup: ${backup}`] : []),
    ...(findings.length ? findings.map(findingLine) : ['No new findings.']),
  ].join('\n');
  return {
    data: {
      dryRun,
      changes: changes.length,
      operations: Object.fromEntries(operations),
      backup,
      findings,
    },
    text,
    warnings,
  };
}
