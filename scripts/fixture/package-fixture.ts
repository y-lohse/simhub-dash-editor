// Zips the authored feature-test dashboard folder into a .simhubdash SimHub can import:
//   npm run fixture:package
import { readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

/**
 * The bytes of a `.simhubdash` holding `folder` (layout: docs/format/package.md). The folder's
 * README.md and simhub-screenshots/ are left out: they document the fixture and are not part of
 * the dashboard.
 */
export function packageDashboardFolder(folder: string): Uint8Array {
  const name = basename(folder);
  const entries: Record<string, Uint8Array> = {};
  for (const path of readdirSync(folder, { recursive: true, encoding: 'utf8' }).sort()) {
    const file = join(folder, path);
    if (!statSync(file).isFile() || path === 'README.md') continue;
    if (path.split(sep)[0] === 'simhub-screenshots') continue;
    entries[[name, ...relative(folder, file).split(sep)].join('\\')] = new Uint8Array(
      readFileSync(file),
    );
  }
  return zipSync(entries);
}

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
export const featureTestFolder = join(repoRoot, 'fixtures', 'feature-test');

function main(): void {
  const output = join(repoRoot, 'fixtures', 'feature-test.simhubdash');
  writeFileSync(output, packageDashboardFolder(featureTestFolder));
  console.log(relative(process.cwd(), output));
}

// Tests import this module, so only run when executed directly.
const invokedScript = process.argv[1];
if (invokedScript !== undefined && realpathSync(invokedScript) === fileURLToPath(import.meta.url)) {
  main();
}
