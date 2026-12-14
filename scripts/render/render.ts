// Renders the screens of a dashboard to PNG files in a headless browser:
//   npm run render -- <.simhubdash file or dashboard folder> [screen name or 0-based index]
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import type { RenderRequest, RenderResponse } from './protocol';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const outputRoot = join(repoRoot, 'render-output');

/** The files as the app's pickers give them: a lone file by name, a folder's files under its name. */
function readInput(path: string): RenderRequest['files'] {
  const encode = (file: string) => readFileSync(file).toString('base64');
  if (statSync(path).isFile()) return [{ path: basename(path), base64: encode(path) }];
  return readdirSync(path, { recursive: true, encoding: 'utf8' })
    .map((entry) => join(path, entry))
    .filter((file) => statSync(file).isFile())
    .map((file) => ({
      path: [basename(path), ...relative(path, file).split(sep)].join('/'),
      base64: encode(file),
    }));
}

function safeFileName(text: string): string {
  return text.replace(/[^\w .-]+/g, '_').trim();
}

async function renderInBrowser(request: RenderRequest): Promise<RenderResponse> {
  const server = await createServer({
    root: repoRoot,
    logLevel: 'warn',
    server: { port: 0, hmr: false },
    // Pre-bundle the page's dependencies up front, so Vite does not reload the page mid-render.
    optimizeDeps: { entries: ['scripts/render/page.html'] },
  });
  await server.listen();
  const browser = await chromium.launch();
  try {
    const url = server.resolvedUrls?.local[0];
    if (url === undefined) throw new Error('Vite did not report a local URL');
    const page = await browser.newPage();
    const response = new Promise<RenderResponse>((resolveResponse, reject) => {
      page.on('pageerror', reject);
      void page.exposeFunction('renderResponse', resolveResponse);
    });
    await page.exposeFunction('renderRequest', () => request);
    await page.goto(new URL('scripts/render/page.html', url).href);
    return await response;
  } finally {
    await browser.close();
    await server.close();
  }
}

async function main(args: string[]): Promise<number> {
  const [input, screen] = args;
  if (input === undefined || args.length > 2) {
    console.error('Usage: npm run render -- <.simhubdash file or dashboard folder> [screen]');
    return 2;
  }
  const response = await renderInBrowser({
    files: readInput(resolve(input)),
    screen: screen ?? null,
  });
  if (!response.ok) {
    console.error(`Cannot render: ${response.error}`);
    return 1;
  }
  for (const warning of response.loadWarnings) console.warn(`warning: ${warning}`);
  const outputDir = join(outputRoot, safeFileName(response.folderName));
  mkdirSync(outputDir, { recursive: true });
  for (const rendered of response.screens) {
    const name = `${String(rendered.index).padStart(2, '0')} ${safeFileName(rendered.name)}.png`;
    const file = join(outputDir, name);
    writeFileSync(file, Buffer.from(rendered.pngBase64, 'base64'));
    console.log(relative(process.cwd(), file));
    for (const warning of rendered.warnings) console.warn(`  warning: ${warning}`);
  }
  return 0;
}

process.exitCode = await main(process.argv.slice(2));
