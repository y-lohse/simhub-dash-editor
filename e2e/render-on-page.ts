import type { Page } from '@playwright/test';
import type { RenderRequest, RenderResponse } from '../scripts/render/protocol';

/** Opens the render page on `page` with `request`; resolves with what the page answers. */
export async function renderOnPage(page: Page, request: RenderRequest): Promise<RenderResponse> {
  const response = new Promise<RenderResponse>((resolve) => {
    void page.exposeFunction('renderResponse', resolve);
  });
  await page.exposeFunction('renderRequest', () => request);
  await page.goto('/scripts/render/page.html');
  return response;
}
