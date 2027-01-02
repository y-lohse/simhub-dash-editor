import { readFileSync } from 'node:fs';
import { chromium, type Browser, type Page } from '@playwright/test';
import type { RenderRequest, RenderResponse } from './protocol';

async function launchBrowser(): Promise<Browser> {
  try {
    return await chromium.launch({ channel: 'chrome' });
  } catch (chromeError) {
    try {
      return await chromium.launch();
    } catch (chromiumError) {
      throw new Error(
        `Could not launch Chrome or Chromium. Install Google Chrome or run npx playwright install chromium.\nChrome: ${String(chromeError)}\nChromium: ${String(chromiumError)}`,
        { cause: chromiumError },
      );
    }
  }
}

async function renderOnPage(
  page: Page,
  script: string,
  request: RenderRequest,
): Promise<RenderResponse> {
  await page.exposeFunction('renderRequest', () => request);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      finish({ ok: false, error: 'Rendering timed out after 60 seconds.' });
    }, 60_000);
    function finish(response: RenderResponse) {
      clearTimeout(timer);
      resolve(response);
    }
    function fail(error: unknown) {
      finish({ ok: false, error: String(error) });
    }
    page.once('pageerror', fail);
    page.once('crash', () => {
      fail('The render page crashed.');
    });
    page.once('close', () => {
      fail('The render page closed before returning a result.');
    });
    void page
      .exposeFunction('renderResponse', finish)
      .then(() => page.addScriptTag({ content: script }))
      .catch(fail);
  });
}

export async function simdashRender(
  request: RenderRequest,
  item: string | null,
): Promise<RenderResponse> {
  try {
    const script = readFileSync(new URL('./page.js', import.meta.url), 'utf8');
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({ offline: true, serviceWorkers: 'block' });
      return await renderOnPage(page, script, item === null ? request : { ...request, item });
    } finally {
      await browser.close();
    }
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}
