import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { png } from '../src/model/test-fixtures/pictures';
import { at, expectNoConsoleErrors, itemIn, open, selected } from './canvas';
import { fileName, treeItem } from './editor';

// An 800 × 480 screen with the widget "panel" (560–760 × 280–440) of "Panel.djson", whose one
// screen holds the image item "slot" (20–120 × 20–120) with no picture. Neither file has images.
const fixture = fileURLToPath(new URL('./fixtures/Pictures', import.meta.url));

expectNoConsoleErrors();
test.slow();
test.use({ viewport: { width: 1600, height: 1000 } });

const RED = png(80, 40);
const BLUE = png(120, 60, { rgb: [0, 0, 255] });

interface Upload {
  name: string;
  bytes: Uint8Array;
}

const file = ({ name, bytes }: Upload) => ({
  name,
  mimeType: 'application/octet-stream',
  buffer: Buffer.from(bytes),
});

/** A drag of files from outside the page, which only a script can make. */
const dragged = (page: Page, files: Upload[]) =>
  page.evaluateHandle(`(() => {
    const transfer = new DataTransfer();
    for (const [name, base64] of ${JSON.stringify(
      files.map(({ name, bytes }) => [name, Buffer.from(bytes).toString('base64')]),
    )}) {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      transfer.items.add(new File([bytes], name));
    }
    return transfer;
  })()`);

const canvasArea = (page: Page) => page.getByRole('region', { name: 'Canvas' });

async function dropOnCanvas(page: Page, x: number, y: number, ...files: Upload[]) {
  const [clientX, clientY] = await at(page, x, y);
  await canvasArea(page).dispatchEvent('drop', {
    dataTransfer: await dragged(page, files),
    clientX,
    clientY,
  });
}

const imagesTab = (page: Page) => page.getByRole('tab', { name: 'Images & fonts' });
const list = (page: Page) => page.getByRole('list', { name: 'Images' });
const rows = (page: Page) => list(page).getByRole('listitem');

async function showImages(page: Page) {
  await imagesTab(page).click();
  await expect(imagesTab(page)).toHaveAttribute('aria-selected', 'true');
}

async function act(page: Page, image: string, action: string) {
  await page.getByRole('button', { name: `Actions for ${image}`, exact: true }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

async function undo(page: Page) {
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Control+z');
}

/** The colour of the screen preview at a point in base pixels. */
const pixel = (page: Page, x: number, y: number) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
    if (canvas === null) return '';
    const scale = canvas.width / 800;
    const data = canvas.getContext('2d')
      .getImageData(Math.round(${String(x)} * scale), Math.round(${String(y)} * scale), 1, 1).data;
    return [...data.slice(0, 3)].map((c) => c.toString(16).padStart(2, '0')).join('');
  })()`);
const expectPixel = (page: Page, x: number, y: number, colour: string) =>
  expect.poll(() => pixel(page, x, y)).toBe(colour);

async function download(page: Page, testInfo: TestInfo, name: string) {
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export to SimHub' }).click();
  const path = testInfo.outputPath(name);
  await (await downloaded).saveAs(path);
  const entries = unzipSync(new Uint8Array(readFileSync(path)));
  const of = (entry: string) => entries[`Pictures\\${entry}`];
  return {
    path,
    djson: (entry: string) => strFromU8(of(entry) ?? new Uint8Array()),
    images: (entry: string) => {
      const zip = of(`${entry}.ressources`);
      return zip === undefined ? null : unzipSync(zip);
    },
  };
}

const picker = (page: Page) =>
  page.getByLabel('Inspected item').getByRole('combobox', { name: 'Image', exact: true });

test('an image is dropped, used in a widget, replaced and deleted', async ({ page }, testInfo) => {
  await open(page, fixture);
  await dropOnCanvas(page, 200, 100, { name: 'logo.png', bytes: RED });

  // An item at the pointer, the picture's size, selected.
  await expect(treeItem(page, 'ImageItem', 'Image 1')).toHaveAttribute('aria-selected', 'true');
  await expectPixel(page, 200, 100, 'ff0000');
  await expectPixel(page, 243, 100, '000000');

  // In the widget, picked from the one list.
  await fileName(page, 'Panel').click();
  await treeItem(page, 'ImageItem', 'slot').click();
  await picker(page).click();
  await page.getByRole('option', { name: 'logo', exact: true }).click();
  await expect(picker(page)).toHaveValue('logo');
  await showImages(page);
  await expect(rows(page)).toContainText('2 uses');

  await page.getByRole('button', { name: 'Actions for logo', exact: true }).click();
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: 'Replace…' }).click();
  await (await choosing).setFiles(file({ name: 'other.png', bytes: BLUE }));
  await expect(rows(page)).toContainText('120 × 60');
  let exported = await download(page, testInfo, 'replaced.simhubdash');
  expect(exported.images('Pictures.djson')?.['logo.png']).toEqual(BLUE);
  expect(exported.images('Panel.djson')?.['logo.png']).toEqual(BLUE);

  await act(page, 'logo', 'Delete');
  const question = page.getByRole('dialog', { name: 'Delete “logo”?' });
  await expect(question.getByRole('list', { name: 'Uses' }).getByRole('listitem')).toHaveText([
    'Pictures.djson › Main › “Image 1” › Image',
    'Panel.djson › Panel screen › “slot” › Image',
  ]);
  await question.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(rows(page)).toHaveCount(0);
  exported = await download(page, testInfo, 'deleted.simhubdash');
  expect(itemIn(exported.djson('Panel.djson'), 'slot')).not.toHaveProperty('Image');
  expect(itemIn(exported.djson('Pictures.djson'), 'Image 1')).not.toHaveProperty('Image');

  await undo(page);
  await expect(rows(page)).toContainText('2 uses');
});

// Everything an SVG could do: run, fetch, and embed a page.
const hostile = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 4 2"
  onload="window.hacked = 'onload'">
  <script>window.hacked = 'script'; parent.hacked = 'parent'; alert(1)</script>
  <style>@import url(http://hostile.invalid/style.css);</style>
  <rect width="2" height="2" fill="#00ff00"/>
  <image href="http://hostile.invalid/image.png" width="1" height="1" x="3"/>
  <use href="http://hostile.invalid/use.svg#a"/>
  <foreignObject width="1" height="1" x="2">
    <body xmlns="http://www.w3.org/1999/xhtml">
      <img src="http://hostile.invalid/foreign.png" onerror="window.hacked = 'onerror'"/>
      <iframe src="http://hostile.invalid/frame"></iframe>
    </body>
  </foreignObject>
</svg>`;

test('nothing in an SVG runs or loads', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('hostile')) requests.push(request.url());
  });
  page.on('dialog', (dialog) => {
    requests.push(dialog.message());
    void dialog.dismiss();
  });
  await open(page, fixture);
  await dropOnCanvas(page, 400, 240, {
    name: 'hostile.svg',
    bytes: new TextEncoder().encode(hostile),
  });
  await expect(selected(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  // It is drawn. A foreign object keeps the browser from reading the canvas back, so the screen is
  // looked at.
  const colour = async () => {
    const [left, top] = await at(page, 350, 220);
    const shot = await page.screenshot({ clip: { x: left, y: top, width: 1, height: 1 } });
    return page.evaluate<string>(`(async () => {
      const bytes = Uint8Array.from(atob('${shot.toString('base64')}'), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes]));
      const context = new OffscreenCanvas(1, 1).getContext('2d');
      context.drawImage(bitmap, 0, 0);
      return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)].join();
    })()`);
  };
  await expect.poll(colour).toBe('0,255,0');

  // The list's thumbnail loads it too.
  await showImages(page);
  await expect(rows(page)).toContainText('200 × 100');
  await expect(list(page).locator('img')).toHaveJSProperty('complete', true);
  expect(await page.evaluate('window.hacked')).toBeUndefined();
  expect(requests).toEqual([]);
  // The SVG's text is nowhere in the page.
  expect(await page.locator('foreignObject, image, body iframe').count()).toBe(0);
});
