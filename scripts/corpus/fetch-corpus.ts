import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

interface CorpusSource {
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

const corpusDir = fileURLToPath(new URL('../../corpus/', import.meta.url));
const scratchDir = join(corpusDir, '.download');
const stampFile = '.corpus-source.json';
const keptEntries = new Set(['local', ...sources.map((source) => source.name)]);

function git(cwd: string, args: string[]): void {
  execFileSync('git', args, { cwd, stdio: ['ignore', 'ignore', 'inherit'] });
}

function sparsePatterns(source: CorpusSource): string {
  const included = Object.values(source.dashboards).map((path) => `/${path}`);
  const excluded = (source.exclude ?? []).map((path) => `!/${path}/`);
  return [...included, ...excluded].join('\n') + '\n';
}

function isUpToDate(target: string, stamp: string): boolean {
  const stampPath = join(target, stampFile);
  return existsSync(stampPath) && readFileSync(stampPath, 'utf8') === stamp;
}

function fetchSource(source: CorpusSource): void {
  const target = join(corpusDir, source.name);
  const stamp = JSON.stringify(source, null, 2) + '\n';
  if (isUpToDate(target, stamp)) {
    console.log(`${source.name}: up to date`);
    return;
  }

  console.log(`${source.name}: fetching ${source.repository} @ ${source.commit}`);
  const checkout = join(scratchDir, source.name);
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
  for (const [entry, path] of Object.entries(source.dashboards)) {
    const from = join(checkout, path);
    if (!existsSync(from)) {
      throw new Error(`${source.name}: ${path} not found at ${source.commit}`);
    }
    const to = join(target, entry);
    mkdirSync(dirname(to), { recursive: true });
    renameSync(from, to);
  }
  // Written last, so an interrupted run is redone next time.
  writeFileSync(join(target, stampFile), stamp);
  rmSync(checkout, { recursive: true, force: true });
}

function removeStaleEntries(): void {
  for (const entry of readdirSync(corpusDir)) {
    if (!keptEntries.has(entry)) {
      console.log(`${entry}: no longer in the corpus, removing`);
      rmSync(join(corpusDir, entry), { recursive: true, force: true });
    }
  }
}

mkdirSync(corpusDir, { recursive: true });
sources.forEach(fetchSource);
rmSync(scratchDir, { recursive: true, force: true });
removeStaleEntries();
