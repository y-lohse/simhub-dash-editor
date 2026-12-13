import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface CorpusSource {
  name: string;
  repository: string;
  commit: string;
  /** Corpus entry name → path inside the repository (a dashboard folder or a `.simhubdash` file). */
  dashboards: Record<string, string>;
  /** Repository paths under `dashboards` that are left out. */
  exclude?: string[];
}

const sources: CorpusSource[] = [
  {
    name: 'simhub-dash',
    repository: 'https://github.com/y-lohse/simhub-dash.git',
    commit: '19c9597ec51970fd5f3e72bce62a2b14df0b6bac',
    dashboards: {
      'Revision Endurance': 'Revision Endurance/source',
      'Revision Endurance.simhubdash': 'Revision Endurance/Revision Endurance.simhubdash',
    },
  },
  {
    name: 'blumlaut-simhub-dashes',
    repository: 'https://github.com/Blumlaut/simhub-dashes.git',
    commit: '42aac46b6a496c2133ca2f903cafdf8db919e031',
    // ADU5 (9 MB of images) and "Porsche 992 GT3" (near-copy of the Cup) are left out to keep the download small.
    dashboards: {
      'IC-7': 'IC-7',
      'UC-10': 'UC-10',
      'Porsche 992 GT3 Cup': 'Porsche 992 GT3 Cup',
      'Idle Screen.simhubdash': 'Idle Screen.simhubdash',
    },
  },
  {
    name: 'dahl-design-dash',
    repository: 'https://github.com/andreasdahl1987/DahlDesignDash.git',
    commit: 'b15725e3695ff5ee79a3b810f58c73e404dc4c54',
    // The repository's release workflow renames DahlDesignDDUDev to DahlDesignDDU before zipping it.
    dashboards: { DahlDesignDDU: 'DahlDesignDDUDev' },
    exclude: ['DahlDesignDDUDev/.vs'],
  },
];

const stampFile = '.corpus-source.json';
const scratchName = '.download';

function git(cwd: string, args: string[]): void {
  execFileSync('git', args, { cwd, stdio: ['ignore', 'ignore', 'inherit'] });
}

function sparsePatterns(source: CorpusSource): string {
  const included = Object.values(source.dashboards).map((path) => `/${path}`);
  const excluded = (source.exclude ?? []).map((path) => `!/${path}/`);
  return [...included, ...excluded].join('\n') + '\n';
}

function stampOf(source: CorpusSource): string {
  return JSON.stringify(source, null, 2) + '\n';
}

function isCreatedByScript(path: string): boolean {
  return existsSync(join(path, stampFile));
}

export function isUpToDate(target: string, source: CorpusSource): boolean {
  const stampPath = join(target, stampFile);
  return (
    existsSync(stampPath) &&
    readFileSync(stampPath, 'utf8') === stampOf(source) &&
    Object.keys(source.dashboards).every((entry) => existsSync(join(target, entry)))
  );
}

function fetchSource(corpusDir: string, source: CorpusSource): void {
  const target = join(corpusDir, source.name);
  if (isUpToDate(target, source)) {
    console.log(`${source.name}: up to date`);
    return;
  }
  if (existsSync(target) && !isCreatedByScript(target)) {
    throw new Error(
      `${target} exists but was not created by this script; move it away (e.g. into corpus/local/) and run again`,
    );
  }

  console.log(`${source.name}: fetching ${source.repository} @ ${source.commit}`);
  const checkout = join(corpusDir, scratchName, source.name);
  rmSync(checkout, { recursive: true, force: true });
  mkdirSync(checkout, { recursive: true });
  git(checkout, ['init', '--quiet']);
  // Keep file bytes exactly as committed, whatever the user's global Git settings.
  git(checkout, ['config', 'core.autocrlf', 'false']);
  git(checkout, ['config', 'core.sparseCheckout', 'true']);
  writeFileSync(join(checkout, '.git', 'info', 'sparse-checkout'), sparsePatterns(source));
  git(checkout, [
    'fetch',
    '--quiet',
    '--depth=1',
    '--filter=blob:none',
    source.repository,
    source.commit,
  ]);
  git(checkout, ['-c', 'advice.detachedHead=false', 'checkout', '--quiet', source.commit]);

  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  // An empty stamp marks the folder as ours while it is filled and never matches, so an interrupted run is redone.
  writeFileSync(join(target, stampFile), '');
  for (const [entry, path] of Object.entries(source.dashboards)) {
    const from = join(checkout, path);
    if (!existsSync(from)) {
      throw new Error(`${source.name}: ${path} not found at ${source.commit}`);
    }
    const to = join(target, entry);
    mkdirSync(dirname(to), { recursive: true });
    renameSync(from, to);
  }
  writeFileSync(join(target, stampFile), stampOf(source));
  rmSync(checkout, { recursive: true, force: true });
}

/** Removes the download folder and sources this script created that are no longer listed; warns about anything else. */
export function removeStaleEntries(corpusDir: string, sourceNames: string[]): void {
  for (const entry of readdirSync(corpusDir)) {
    const path = join(corpusDir, entry);
    if (entry === 'local' || sourceNames.includes(entry)) {
      continue;
    }
    if (entry === scratchName) {
      rmSync(path, { recursive: true, force: true });
    } else if (isCreatedByScript(path)) {
      console.log(`${entry}: no longer in the corpus, removing`);
      rmSync(path, { recursive: true, force: true });
    } else {
      console.warn(
        `${entry}: not created by this script, left alone (hand-added dashboards belong in local/)`,
      );
    }
  }
}

function main(): void {
  const corpusDir = fileURLToPath(new URL('../../corpus/', import.meta.url));
  mkdirSync(corpusDir, { recursive: true });
  for (const source of sources) {
    fetchSource(corpusDir, source);
  }
  removeStaleEntries(
    corpusDir,
    sources.map((source) => source.name),
  );
}

// Tests import this module, so only run when executed directly.
const invokedScript = process.argv[1];
if (invokedScript !== undefined && realpathSync(invokedScript) === fileURLToPath(import.meta.url)) {
  main();
}
