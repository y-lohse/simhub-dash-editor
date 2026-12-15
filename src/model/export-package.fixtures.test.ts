import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  importCases,
  revisionEndurance,
  type FixtureDashboard,
} from '../../scripts/fixture/fixture-dashboards';
import { readDashboardFolder, readSimhubdash, type DashboardFiles } from './dashboard-files';
import { writeDashboardFolder, writeSimhubdash } from './export-package';
import { parseDashboardFiles } from './parse-package';

function readFixtureDashboard(dashboard: FixtureDashboard): DashboardFiles {
  const result =
    dashboard.kind === 'simhubdash'
      ? readSimhubdash(readFileSync(dashboard.path))
      : readDashboardFolder(
          readdirSync(dashboard.path, { recursive: true, encoding: 'utf8' })
            .map((path) => join(dashboard.path, path))
            .filter((path) => statSync(path).isFile())
            .map((path) => ({
              path: `${basename(dashboard.path)}/${relative(dashboard.path, path).split(sep).join('/')}`,
              bytes: new Uint8Array(readFileSync(path)),
            })),
        );
  if (!result.ok) throw new Error(result.error.message);
  return result.files;
}

function parse(files: DashboardFiles) {
  const parsed = parseDashboardFiles(files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed;
}

/** Every file the reader kept, keyed by its path in the dashboard folder. */
function filesByPath(files: DashboardFiles): Map<string, Uint8Array> {
  return new Map(
    [files.main, ...files.widgets]
      .flatMap((dash) => [
        dash.djson,
        dash.metadata,
        dash.ressources,
        dash.carclasses,
        dash.thumbnail,
        ...dash.screenPreviews,
      ])
      .concat(files.fonts, files.otherFiles)
      .filter((file) => file !== undefined)
      .map((file) => [file.path, file.bytes]),
  );
}

// Normalisations, each for a difference SimHub does not see:
// - JSON files (.djson, .metadata) are compared after JSON.parse and JSON.stringify. This drops
//   whitespace, a byte order mark and number formatting (`99.0` and `99` are the same number; see
//   "Serialisation details" in docs/format/simhub-item-model.md). Key order is NOT normalised, and
//   strings, including `\r\n` inside expressions, are compared exactly.
// - Zips (.simhubdash, .ressources) are compared by entry names and entry bytes: compression,
//   timestamps and entry order are not kept.
// - Files the reader leaves out (`_Backups/`, OS junk) are not expected back; that is the reader's
//   rule, tested with it.
// - The .simhubdash entry names are compared after the reader strips the folder and turns `\` into
//   `/`; the export's own layout is unit-tested.
const normalisedJson = (bytes: Uint8Array) =>
  JSON.stringify(JSON.parse(strFromU8(bytes).replace(/^\uFEFF/, '')));

// Bytes are compared by digest: a failing toEqual on megabytes of images never finishes its diff.
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

const zipDigests = (bytes: Uint8Array) =>
  Object.fromEntries(
    Object.entries(unzipSync(bytes)).map(([name, entry]) => [name, digest(entry)]),
  );

/** The model as text, key order included, with every byte array replaced by its digest. */
const modelText = (value: unknown) =>
  JSON.stringify(value, (_key, child: unknown) =>
    child instanceof Uint8Array ? digest(child) : child,
  );

function expectSameFile(path: string, actual: Uint8Array, expected: Uint8Array): void {
  if (path.endsWith('.djson') || path.endsWith('.djson.metadata')) {
    expect(normalisedJson(actual), path).toBe(normalisedJson(expected));
  } else if (path.endsWith('.djson.ressources')) {
    expect(zipDigests(actual), path).toEqual(zipDigests(expected));
  } else {
    expect(digest(actual), path).toBe(digest(expected));
  }
}

function roundTripTests(dashboard: FixtureDashboard): void {
  it('writes back every file of the dashboard, JSON-equal or byte-equal', () => {
    const source = readFixtureDashboard(dashboard);
    const exported = writeDashboardFolder(parse(source).dashboardPackage);
    const expected = filesByPath(source);

    expect(exported.map((file) => file.path).sort()).toEqual([...expected.keys()].sort());
    for (const file of exported) {
      expectSameFile(file.path, file.bytes, expected.get(file.path) ?? new Uint8Array());
    }
  });

  it('parses the exported .simhubdash back into the same model, with the same warnings', () => {
    const original = parse(readFixtureDashboard(dashboard));
    const read = readSimhubdash(writeSimhubdash(original.dashboardPackage));
    if (!read.ok) throw new Error(read.error.message);
    expect(read.warnings).toEqual([]);
    const reparsed = parse(read.files);

    expect(reparsed.warnings).toEqual(original.warnings);
    expect(modelText(reparsed.dashboardPackage)).toBe(modelText(original.dashboardPackage));
  });
}

describe.each(revisionEndurance)('export round trip: $id', roundTripTests);

describe('export round trip: fixtures/import-cases', () => {
  it('imports with a warning for the unsupported item and the missing widget only', () => {
    expect(parse(readFixtureDashboard(importCases)).warnings).toEqual([
      'Main dash.djson: 1 item of type "DialGaugeItem" cannot be edited or drawn yet; kept unchanged.',
      'Inner widget.djson: widget item "missing" uses "Missing widget.djson", which is not in the dashboard folder.',
    ]);
  });

  roundTripTests(importCases);
});

describe('export round trip: fixtures/feature-test', () => {
  const fixture: FixtureDashboard = {
    id: 'fixtures/feature-test',
    path: fileURLToPath(new URL('../../fixtures/feature-test', import.meta.url)),
    kind: 'folder',
  };

  it('imports with no warnings', () => {
    expect(parse(readFixtureDashboard(fixture)).warnings).toEqual([]);
  });

  roundTripTests(fixture);
});
