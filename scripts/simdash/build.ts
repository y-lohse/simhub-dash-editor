import { execFileSync } from 'node:child_process';
import { chmodSync, writeFileSync } from 'node:fs';
import { build } from 'vite';

const outDir = '.simdash-build';
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir,
    lib: {
      entry: 'scripts/render/render-page.ts',
      formats: ['iife'],
      name: 'SimdashPage',
      fileName: () => 'page.js',
    },
  },
});
await build({
  configFile: false,
  publicDir: false,
  ssr: { noExternal: ['opentype.js'] },
  build: {
    outDir,
    emptyOutDir: false,
    ssr: 'scripts/simdash/main.ts',
    rolldownOptions: { output: { entryFileNames: 'simdash.js', banner: '#!/usr/bin/env node' } },
  },
});
const cli = `${outDir}/simdash.js`;
chmodSync(cli, 0o755);
writeFileSync(
  'skills/simhub-dashboards/references/reference.md',
  execFileSync(process.execPath, [cli, 'reference']),
);
