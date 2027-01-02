import { randomUUID } from 'node:crypto';
import { inputWarnings } from '../../src/app/formula-inputs';
import { createDefaultLeaderboardField } from '../../src/formula/leaderboard-field';
import {
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { simdashReference } from '../../src/app/simdash-reference';
import { loadPickedFiles } from '../../src/app/load-dashboard';
import { localDateTicks } from '../../src/app/temporal-text';
import { parseSets, tryFormula } from '../../src/app/try-formula';
import { checkDashboard } from '../../src/live/check-dashboard';
import { showDashboard } from '../../src/model/show-dashboard';
import { simdashRender } from '../render/simdash-render';
import type { LiveFrameRequest, RenderRequest } from '../render/protocol';
import { readInput } from '../render/read-input';
import { changeCommand, changeHelp, type Writer } from './command-change';

const help = new Map([
  [
    'show',
    'show <dashboard> [--widget FILE] [--screen NAME|INDEX] [--item NAME|PATH]\nExample: simdash show "My Dash" --screen 0 --item 1.0',
  ],
  ['reference', 'reference [words...]\nExample: simdash reference TextItem FontSize'],
  [
    'try',
    'try <dashboard> <formula> [--set NAME=VALUE,...]...\nEach row is a fresh first driving frame at 0 ms.\nExample: simdash try "My Dash" "[Rpms]/1000" --set Rpms=0,2000,4000',
  ],
  ['check', 'check <dashboard>\nExample: simdash check My.simhubdash'],
  [
    'render',
    'render <dashboard> [--widget FILE] [--screen NAME|INDEX] [--item NAME|PATH] [--live] [--game-state driving|inPits|idle] [--set NAME=VALUE]... [--out DIR]\nExample: simdash render My.simhubdash --live --set Fuel=3 --out pictures',
  ],
]);

type Result =
  | { error: string; warnings?: readonly string[] }
  | { text: string; data: unknown; warnings?: readonly string[]; failed?: boolean };

function outputInsideDashboard(input: string, output: string) {
  if (!statSync(input).isDirectory()) return false;
  let parent = output;
  while (!existsSync(parent)) {
    if (parent === dirname(parent)) return true;
    parent = dirname(parent);
  }
  const path = relative(realpathSync(input), realpathSync(parent));
  return !isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`);
}

export async function command(args: string[], write?: Writer): Promise<Result> {
  const [name, ...rest] = args;
  const usage = `Usage: simdash ${[...help.keys(), ...changeHelp.keys()].join('|')} [--json]. Run simdash <command> --help for examples.`;
  if (name === '--help' || name === '-h') return { text: usage, data: usage };
  const change = name && changeHelp.get(name);
  if (name && change) {
    try {
      return await changeCommand(name, rest, change, write);
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }
  const description = name && help.get(name);
  if (!description) return { error: usage };
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      json: { type: 'boolean' },
      screen: { type: 'string' },
      item: { type: 'string' },
      widget: { type: 'string' },
      set: { type: 'string', multiple: true },
      live: { type: 'boolean' },
      'game-state': { type: 'string' },
      out: { type: 'string' },
    },
  });
  for (const key of Object.keys(values)) {
    if (key === 'help' || key === 'json' || name === 'render') continue;
    if (name === 'show' && ['screen', 'item', 'widget'].includes(key)) continue;
    if (name === 'try' && key === 'set') continue;
    return { error: `Unknown option --${key}. See simdash ${name} --help.` };
  }
  const example = `Usage: simdash ${description}\nAdd --json for structured output.`;
  if (values.help) return { text: example, data: example };
  if (name === 'reference') return simdashReference(positionals);
  const [source, formula] = positionals;
  if (!source || positionals.length !== (name === 'try' ? 2 : 1)) return { error: example };
  const input = resolve(source);
  const files = readInput(input);
  const screen = values.screen ?? null;
  const widget = values.widget ?? null;
  const item = values.item ?? null;
  const sets = values.set ?? [];
  if (name === 'render') {
    const output = resolve(values.out ?? 'render-output');
    if (outputInsideDashboard(input, output))
      return { error: 'Choose --out outside the dashboard.' };
    const live = liveRequest(sets, values['game-state'], values.live ?? false);
    if (live && 'error' in live) return live;
    return render({ files, screen, widget, live }, item, output);
  }
  const loaded = await loadPickedFiles(
    files.map(({ path, base64 }) => ({
      path,
      file: new File([Buffer.from(base64, 'base64')], path),
    })),
  );
  if (!loaded.ok) return loaded;
  const { dashboardPackage: pkg, warnings } = loaded;
  if (name === 'check') {
    const result = checkDashboard(pkg, warnings);
    return { ...result, failed: result.data.some((finding) => finding.severity === 'error') };
  }
  if (formula === undefined) return { ...showDashboard(pkg, screen, item, widget), warnings };
  const result = tryFormula(pkg, formula, sets);
  return { ...result, warnings: [...warnings, ...(result.warnings ?? [])] };
}

function liveRequest(
  sets: string[],
  state: string | undefined,
  live: boolean,
): LiveFrameRequest | null | { error: string } {
  if (!live && state === undefined && !sets.length) return null;
  const gameState = state ?? 'driving';
  if (gameState !== 'driving' && gameState !== 'inPits' && gameState !== 'idle')
    return { error: 'Choose --game-state driving, inPits or idle.' };
  const parsed = parseSets(sets);
  if ('error' in parsed) return parsed;
  const [sample] = parsed.rows;
  if (!sample || parsed.rows.length !== 1) return { error: 'Use one value per --set for render.' };
  if ('error' in sample) return sample;
  return {
    gameState,
    setValues: sample.values,
    field: createDefaultLeaderboardField(),
    nowTicks: localDateTicks(new Date()),
    nowMs: 0,
    random: Math.random(),
  };
}

async function render(
  request: RenderRequest,
  item: string | null,
  output: string,
): Promise<Result> {
  const result = await simdashRender(request, item);
  if (!result.ok) return result;
  if (!result.screens.length) return { error: 'No screens to render.' };
  mkdirSync(output, { recursive: true });
  const warnings = [
    ...result.loadWarnings,
    ...inputWarnings(result.inputs, Object.keys(request.live?.setValues ?? {})),
  ];
  const data = result.screens.map((image) => {
    warnings.push(...image.warnings, ...image.problems);
    const safe = image.name
      .replace(/[^\w .-]+/g, '_')
      .trim()
      .slice(0, 100);
    const path = join(output, `${String(image.index).padStart(2, '0')} ${safe}.png`);
    // Replace the directory entry, never follow a link to a dashboard file.
    const temporary = join(output, `${randomUUID()}.tmp`);
    try {
      writeFileSync(temporary, Buffer.from(image.pngBase64, 'base64'), { flag: 'wx' });
      renameSync(temporary, path);
    } finally {
      rmSync(temporary, { force: true });
    }
    return path;
  });
  return { data, text: data.join('\n'), warnings };
}
