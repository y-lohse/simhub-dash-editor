import { chmodSync } from 'node:fs';
import { build } from 'vite';

const outDir = '.dash-build';
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir,
    lib: {
      entry: 'scripts/render/render-page.ts',
      formats: ['iife'],
      name: 'DashPage',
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
    ssr: 'scripts/dash/main.ts',
    rolldownOptions: { output: { entryFileNames: 'dash.js', banner: '#!/usr/bin/env node' } },
  },
});
chmodSync(`${outDir}/dash.js`, 0o755);
