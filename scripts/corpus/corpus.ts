import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'vitest';

export interface CorpusDashboard {
  /** Path relative to the corpus folder, e.g. `simhub-dash/Revision Endurance`. */
  id: string;
  path: string;
  kind: 'folder' | 'simhubdash';
}

const corpusDir = fileURLToPath(new URL('../../corpus/', import.meta.url));

function isHidden(name: string): boolean {
  return name.startsWith('.');
}

/** Dashboards are the folders and `.simhubdash` files one level below each source folder (including `local/`). */
export function listCorpusDashboards(dir: string): CorpusDashboard[] {
  if (!existsSync(dir)) {
    return [];
  }
  const dashboards: CorpusDashboard[] = [];
  for (const source of readdirSync(dir, { withFileTypes: true })) {
    if (!source.isDirectory() || isHidden(source.name)) {
      continue;
    }
    for (const entry of readdirSync(join(dir, source.name), { withFileTypes: true })) {
      if (isHidden(entry.name)) {
        continue;
      }
      const id = `${source.name}/${entry.name}`;
      const path = join(dir, source.name, entry.name);
      if (entry.isDirectory()) {
        dashboards.push({ id, path, kind: 'folder' });
      } else if (entry.name.toLowerCase().endsWith('.simhubdash')) {
        dashboards.push({ id, path, kind: 'simhubdash' });
      }
    }
  }
  return dashboards.sort((a, b) => a.id.localeCompare(b.id));
}

/** Runs `body` inside a `describe` per corpus dashboard, or reports one skipped test when the corpus is absent. */
export function describeEachCorpusDashboard(
  title: string,
  body: (dashboard: CorpusDashboard) => void,
): void {
  const dashboards = listCorpusDashboards(corpusDir);
  if (dashboards.length === 0) {
    describe.skip(title, () => {
      it('needs the corpus: run `npm run corpus`', () => undefined);
    });
    return;
  }
  describe.each(dashboards)(`${title}: $id`, body);
}
