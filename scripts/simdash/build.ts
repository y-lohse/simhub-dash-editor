import { chmodSync } from 'node:fs';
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
chmodSync(`${outDir}/simdash.js`, 0o755);
