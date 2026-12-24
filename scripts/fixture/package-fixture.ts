// Zips the to-confirm dashboard folder, the only fixture loaded into SimHub, into a .simhubdash:
//   npm run fixture:package
import { readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

/**
 * The bytes of a `.simhubdash` holding `folder` (layout: docs/format/package.md). The folder's
 * README.md is left out: it documents the fixture and is not part of the dashboard. So are the
 * packages in it, which are dashboards of their own.
 */
export function packageDashboardFolder(folder: string): Uint8Array {
  const name = basename(folder);
  const entries: Record<string, Uint8Array> = {};
  for (const path of readdirSync(folder, { recursive: true, encoding: 'utf8' }).sort()) {
    const file = join(folder, path);
    if (!statSync(file).isFile() || path === 'README.md' || path.endsWith('.simhubdash')) continue;
    entries[[name, ...relative(folder, file).split(sep)].join('\\')] = new Uint8Array(
      readFileSync(file),
    );
  }
  // fflate writes DOS dates from local-time fields, so a local-time constant gives the same bytes in
  // every time zone.
  return zipSync(entries, { mtime: new Date(1980, 0, 1) });
}

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
export const toConfirmFolder = join(repoRoot, 'fixtures', 'to-confirm');
export const toConfirmPackage = join(repoRoot, 'fixtures', 'to-confirm.simhubdash');

function main(): void {
  writeFileSync(toConfirmPackage, packageDashboardFolder(toConfirmFolder));
  console.log(relative(process.cwd(), toConfirmPackage));
}

// Tests import this module, so only run when executed directly.
const invokedScript = process.argv[1];
if (invokedScript !== undefined && realpathSync(invokedScript) === fileURLToPath(import.meta.url)) {
  main();
}
