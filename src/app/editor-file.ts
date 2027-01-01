// The editor's own file in the dashboard's folder: docs/decisions/0045-the-editors-own-file.md.
import type { DashboardPackage } from '../model/dashboard';
import { EDITOR_FILE } from '../model/dashboard-files';
import {
  fromStoredGuides,
  NO_GUIDES,
  toStoredGuides,
  type Guides,
  type StoredGuides,
} from './guides';

const VERSION = 1;

/** What the file holds besides the guides of the open dashboard, to be written back. */
export interface KeptData {
  /** Of `.djson` files that could not be read, and so are not part of the open dashboard. */
  readonly guides: readonly StoredGuides[];
  /** The keys the editor does not know. */
  readonly others: Readonly<Record<string, unknown>>;
}

export const NOTHING_KEPT: KeptData = { guides: [], others: {} };

/** A dashboard as its files give it. */
export interface LoadedDashboard {
  /** Without the editor's file, unless that could not be read. */
  readonly dashboardPackage: DashboardPackage;
  readonly guides: Guides;
  /** Null when the editor's file could not be read: it is then never written. */
  readonly keptData: KeptData | null;
  readonly warnings: readonly string[];
}

/** Takes the editor's file out of a dashboard that was just read. */
export function takeEditorFile(
  dashboardPackage: DashboardPackage,
  warnings: readonly string[],
): LoadedDashboard {
  const { otherFiles } = dashboardPackage;
  const file = otherFiles.find(({ path }) => path === EDITOR_FILE);
  if (file === undefined) {
    return { dashboardPackage, guides: NO_GUIDES, keptData: NOTHING_KEPT, warnings };
  }
  const read = parse(file.bytes);
  if (!read.ok) {
    const warning =
      `"${EDITOR_FILE}" ${read.problem}, so the guides in it cannot be read. ` +
      'The file is left as it is, and guides are not saved to it.';
    return {
      dashboardPackage,
      guides: NO_GUIDES,
      keptData: null,
      warnings: [...warnings, warning],
    };
  }
  const rest = otherFiles.filter((other) => other !== file);
  const unread = read.guides.filter(({ fileName }) => rest.some(({ path }) => path === fileName));
  return {
    dashboardPackage: { ...dashboardPackage, otherFiles: rest },
    guides: fromStoredGuides(dashboardPackage, read.guides),
    keptData: { guides: unread, others: read.others },
    warnings,
  };
}

/** The dashboard as it is saved and exported; the same object when the editor adds no file. */
export function withEditorFile(
  dashboardPackage: DashboardPackage,
  guides: Guides,
  keptData: KeptData | null,
): DashboardPackage {
  if (keptData === null) return dashboardPackage;
  const text = write(
    [...toStoredGuides(dashboardPackage, guides), ...keptData.guides],
    keptData.others,
  );
  if (text === null) return dashboardPackage;
  const file = { path: EDITOR_FILE, bytes: new TextEncoder().encode(text) };
  return { ...dashboardPackage, otherFiles: [...dashboardPackage.otherFiles, file] };
}

type Parsed =
  | { ok: true; guides: readonly StoredGuides[]; others: KeptData['others'] }
  | { ok: false; problem: string };

const DAMAGED: Parsed = { ok: false, problem: 'is damaged' };

function parse(bytes: Uint8Array): Parsed {
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return DAMAGED;
  }
  if (!isObject(json)) return DAMAGED;
  const { version, guides = {}, ...others } = json;
  if (typeof version === 'number' && version > VERSION) {
    return { ok: false, problem: 'was saved by a later version of the editor' };
  }
  const read = version === VERSION ? readGuides(guides) : null;
  return read === null ? DAMAGED : { ok: true, guides: read, others };
}

/** Null when anything in it is not as the editor writes it, so that nothing is lost by writing it. */
function readGuides(files: unknown): StoredGuides[] | null {
  if (!isObject(files)) return null;
  const read: StoredGuides[] = [];
  for (const [fileName, screens] of Object.entries(files)) {
    if (!isObject(screens)) return null;
    for (const [key, lines] of Object.entries(screens)) {
      if (!isObject(lines)) return null;
      const { x = [], y = [], ...unknown } = lines;
      if (!isPositions(x) || !isPositions(y) || Object.keys(unknown).length > 0) return null;
      read.push({
        fileName,
        screen: screenOfKey(key),
        guides: [
          ...x.map((at) => ({ axis: 'x' as const, at })),
          ...y.map((at) => ({ axis: 'y' as const, at })),
        ],
      });
    }
  }
  return read;
}

/** Null when there is nothing to keep. */
function write(guides: readonly StoredGuides[], others: KeptData['others']): string | null {
  const keys = Object.entries(others);
  if (guides.length + keys.length === 0) return null;
  const fileNames = [...new Set(guides.map(({ fileName }) => fileName))].sort();
  const files = fileNames.map((fileName): Entry => {
    const screens = guides.filter((each) => each.fileName === fileName);
    return [fileName, block(screens.map(screenEntry), '    ')];
  });
  return `${block(
    [
      ['version', String(VERSION)],
      ...(files.length === 0 ? [] : [['guides', block(files, '  ')] as const]),
      ...keys.map(([key, value]): Entry => [
        key,
        JSON.stringify(value, null, 2).replaceAll('\n', '\n  '),
      ]),
    ],
    '',
  )}\n`;
}

/** A key and its value as JSON. */
type Entry = readonly [key: string, json: string];

function block(entries: readonly Entry[], indent: string): string {
  const lines = entries.map(([key, json]) => `${indent}  ${JSON.stringify(key)}: ${json}`);
  return `{\n${lines.join(',\n')}\n${indent}}`;
}

function screenEntry({ screen, guides }: StoredGuides): Entry {
  const list = (axis: 'x' | 'y') =>
    guides
      .filter((guide) => guide.axis === axis)
      .map(({ at }) => at)
      .sort((a, b) => a - b)
      .join(', ');
  return [keyOfScreen(screen), `{ "x": [${list('x')}], "y": [${list('y')}] }`];
}

// A `#` and the place, counted from 1. A `ScreenId` that starts with `#` gets another one.
function keyOfScreen(screen: string | number): string {
  if (typeof screen === 'number') return `#${String(screen + 1)}`;
  return screen.startsWith('#') ? `#${screen}` : screen;
}

function screenOfKey(key: string): string | number {
  if (/^#\d+$/.test(key)) return Number(key.slice(1)) - 1;
  return key.startsWith('#') ? key.slice(1) : key;
}

function isPositions(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(Number.isFinite);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
