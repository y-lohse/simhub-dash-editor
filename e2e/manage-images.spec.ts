import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { jpgHeaders, png } from '../src/model/test-fixtures/pictures';
import { at, expectNoConsoleErrors, itemIn, open, selected } from './canvas';
import { items, topLevelItems, treeItem } from './editor';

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
const showItems = (page: Page) => page.getByRole('tab', { name: 'Items' }).click();

async function act(page: Page, image: string, action: string) {
  await page.getByRole('button', { name: `Actions for ${image}`, exact: true }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

async function undo(page: Page) {
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Control+z');
}
async function redo(page: Page) {
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Control+Shift+z');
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

const openScreen = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name }).first().click();

const picker = (page: Page) =>
  page.getByLabel('Inspected item').getByRole('combobox', { name: 'Image', exact: true });

test('an image is dropped, renamed, replaced, used in a widget and deleted, each undone', async ({
  page,
}, testInfo) => {
  await open(page, fixture);
  await dropOnCanvas(page, 200, 100, { name: 'logo.png', bytes: RED });

  // An item at the pointer, the picture's size, selected.
  await expect(treeItem(page, 'ImageItem', 'Image 1')).toHaveAttribute('aria-selected', 'true');
  await expect(selected(page)).toHaveCount(1);
  await expectPixel(page, 200, 100, 'ff0000');
  await expectPixel(page, 243, 100, '000000');
  // One step: the item and the picture go together.
  await undo(page);
  await expect(topLevelItems(page)).toHaveCount(1);
  await showImages(page);
  await expect(rows(page)).toHaveCount(0);
  await redo(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText('logo');
  await expect(rows(page)).toContainText('80 × 40');
  await expect(rows(page)).toContainText('1 use');

  await act(page, 'logo', 'Rename');
  await page.getByRole('textbox', { name: 'Image name' }).fill('mark');
  await page.getByRole('textbox', { name: 'Image name' }).press('Enter');
  await expect(rows(page)).toContainText('mark');
  await expect(page.getByRole('button', { name: 'Actions for mark' })).toBeFocused();
  await expectPixel(page, 200, 100, 'ff0000');
  await undo(page);
  await expect(rows(page)).toContainText('logo');
  await redo(page);
  await expect(rows(page)).toContainText('mark');

  await page.getByRole('button', { name: 'Actions for mark' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: 'Replace…' }).click();
  await (await chooser).setFiles(file({ name: 'other.png', bytes: BLUE }));
  // The same name, the new picture, and the automatic size follows.
  await expect(rows(page)).toContainText('mark');
  await expect(rows(page)).toContainText('120 × 60');
  await expectPixel(page, 243, 100, '0000ff');
  await expectPixel(page, 200, 100, '0000ff');
  await undo(page);
  await expectPixel(page, 200, 100, 'ff0000');
  await expectPixel(page, 243, 100, '000000');
  await redo(page);
  await expectPixel(page, 243, 100, '0000ff');

  // In the widget, picked from the one list: a copy goes there.
  await showItems(page);
  await openScreen(page, 'Panel screen');
  await treeItem(page, 'ImageItem', 'slot').click();
  await picker(page).click();
  await page.getByRole('option', { name: 'mark', exact: true }).click();
  await expect(picker(page)).toHaveValue('mark');
  await showImages(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText('2 uses');
  let exported = await download(page, testInfo, 'used.simhubdash');
  expect(Object.keys(exported.images('Panel.djson') ?? {})).toEqual(['mark.png']);
  expect(exported.images('Panel.djson')?.['mark.png']).toEqual(BLUE);
  await undo(page);
  await expect(rows(page)).toContainText('1 use');
  exported = await download(page, testInfo, 'unused.simhubdash');
  expect(exported.images('Panel.djson')).toBeNull();
  await redo(page);
  await expect(rows(page)).toContainText('2 uses');

  await act(page, 'mark', 'Delete');
  const question = page.getByRole('dialog', { name: 'Delete “mark”?' });
  const uses = question.getByRole('list', { name: 'Uses' }).getByRole('listitem');
  await expect(uses).toHaveText([
    'Pictures.djson › Main › “Image 1” › Image',
    'Panel.djson › Panel screen › “slot” › Image',
  ]);
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  await act(page, 'mark', 'Delete');
  await question.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(rows(page)).toHaveCount(0);
  exported = await download(page, testInfo, 'deleted.simhubdash');
  expect(itemIn(exported.djson('Panel.djson'), 'slot')).not.toHaveProperty('Image');
  expect(itemIn(exported.djson('Pictures.djson'), 'Image 1')).not.toHaveProperty('Image');
  await undo(page);
  await expect(rows(page)).toContainText('2 uses');

  // The browser's storage keeps the bytes and knows the copy.
  await expect(page.getByRole('status')).toHaveText('Saved in this browser');
  await page.reload();
  await showImages(page);
  await expect(rows(page)).toContainText('2 uses');
  exported = await download(page, testInfo, 'reloaded.simhubdash');
  expect(exported.images('Pictures.djson')?.['mark.png']).toEqual(BLUE);
  expect(exported.images('Panel.djson')?.['mark.png']).toEqual(BLUE);

  // And the exported file opens with all of it.
  await page.getByLabel('Open a .simhubdash file').setInputFiles(exported.path);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await showImages(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText('2 uses');
  await expectPixel(page, 243, 100, '0000ff');
});

test('an unedited dashboard exports the files it had', async ({ page }, testInfo) => {
  await open(page, fixture);
  await showImages(page);
  const exported = await download(page, testInfo, 'untouched.simhubdash');
  for (const name of ['Pictures.djson', 'Panel.djson']) {
    expect(exported.djson(name)).toBe(readFileSync(`${fixture}/${name}`, 'utf8').trimEnd());
    expect(exported.images(name)).toBeNull();
  }
});

test('the list takes files by button and drop, and says why it refuses one', async ({ page }) => {
  await open(page, fixture);
  await showImages(page);
  await page.getByLabel('Add image files').setInputFiles([
    file({ name: 'logo.png', bytes: RED }),
    file({ name: 'Logo.png', bytes: BLUE }),
    file({ name: 'empty.png', bytes: new Uint8Array() }),
    file({ name: 'picture.png', bytes: new TextEncoder().encode('GIF89a') }),
    file({ name: 'broken.png', bytes: RED.subarray(0, 30) }),
    // Headers with no picture behind them: only the browser can tell.
    file({ name: 'hollow.jpg', bytes: jpgHeaders(8, 8) }),
    file({ name: 'wide.png', bytes: png(4097, 1) }),
  ]);
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(1)).toContainText('Logo 2');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('“empty.png” is empty.');
  await expect(alert).toContainText('“picture.png” is not a PNG, JPG or SVG image.');
  await expect(alert).toContainText('“broken.png” cannot be read');
  await expect(alert).toContainText('“hollow.jpg” cannot be read: the browser cannot draw it.');
  await expect(alert).toContainText('“wide.png” is very large (more than 4096 pixels');

  const drop = page.getByTestId('images-drop');
  await drop.dispatchEvent('drop', {
    dataTransfer: await dragged(page, [{ name: 'flag.png', bytes: RED }]),
  });
  await expect(rows(page)).toHaveCount(4);
  // Adding to the list makes no item, and an unused image goes without a question.
  await act(page, 'flag', 'Delete');
  await expect(rows(page)).toHaveCount(3);
  await showItems(page);
  await expect(topLevelItems(page)).toHaveCount(1);

  // At its narrowest the list still shows its actions, by keyboard too.
  await showImages(page);
  const panel = page.getByRole('separator', { name: 'Resize screens and items' });
  await panel.focus();
  for (let step = 0; step < 20; step++) await page.keyboard.press('ArrowLeft');
  const actions = page.getByRole('button', { name: 'Actions for logo', exact: true });
  await expect(actions).toBeInViewport({ ratio: 1 });
  await actions.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
});

test('several files dropped on the canvas make several items in one step', async ({ page }) => {
  await open(page, fixture);
  await dropOnCanvas(
    page,
    100,
    100,
    { name: 'one.png', bytes: RED },
    { name: 'two.png', bytes: BLUE },
  );
  await expect(topLevelItems(page)).toHaveCount(3);
  await expect(selected(page)).toHaveCount(2);
  await undo(page);
  await expect(topLevelItems(page)).toHaveCount(1);
});

test('nothing is added in Preview, and a dashboard dropped on the canvas opens', async ({
  page,
}, testInfo) => {
  await open(page, fixture);
  const { path } = await download(page, testInfo, 'whole.simhubdash');
  await page.getByRole('button', { name: 'Preview' }).click();
  await dropOnCanvas(page, 100, 100, { name: 'logo.png', bytes: RED });
  await expect(page.getByRole('alert')).toContainText('Leave Preview to add images.');
  await page.getByRole('button', { name: 'Preview' }).click();
  await showImages(page);
  await expect(rows(page)).toHaveCount(0);

  await showItems(page);
  await items(page).getByRole('treeitem').first().dblclick();
  await page.keyboard.type('renamed');
  await page.keyboard.press('Enter');
  await dropOnCanvas(page, 100, 100, {
    name: 'again.simhubdash',
    bytes: new Uint8Array(readFileSync(path)),
  });
  // It asks, as any dashboard that would replace one with changes does.
  await expect(page.getByRole('dialog', { name: 'Open another dashboard?' })).toBeVisible();
});

test('a new image can be added from the list of an image item of a widget', async ({
  page,
}, testInfo) => {
  await open(page, fixture);
  await openScreen(page, 'Panel screen');
  await treeItem(page, 'ImageItem', 'slot').click();
  await picker(page).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('option', { name: 'Add image…' }).click();
  await (await chooser).setFiles(file({ name: 'gear.png', bytes: RED }));
  await expect(picker(page)).toHaveValue('gear');
  const exported = await download(page, testInfo, 'widget.simhubdash');
  expect(Object.keys(exported.images('Panel.djson') ?? {})).toEqual(['gear.png']);
  expect(exported.images('Pictures.djson')).toBeNull();
  await undo(page);
  await expect(picker(page)).not.toHaveValue('gear');

  // Dropped on the widget's own canvas, a picture goes into the widget's file.
  await canvasArea(page).dispatchEvent('drop', {
    dataTransfer: await dragged(page, [{ name: 'cog.png', bytes: BLUE }]),
    clientX: (await canvasArea(page).boundingBox())?.x,
    clientY: (await canvasArea(page).boundingBox())?.y,
  });
  await expect(topLevelItems(page)).toHaveCount(2);
  const dropped = await download(page, testInfo, 'canvas.simhubdash');
  expect(Object.keys(dropped.images('Panel.djson') ?? {})).toEqual(['cog.png']);
  expect(dropped.images('Pictures.djson')).toBeNull();
});

test('an item takes its picture to another file, pasted or moved in the list', async ({
  page,
}, testInfo) => {
  await open(page, fixture);
  await dropOnCanvas(page, 200, 100, { name: 'logo.png', bytes: RED });
  const added = treeItem(page, 'ImageItem', 'Image 1');
  await expect(added).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Control+c');
  await openScreen(page, 'Panel screen');
  await expect(treeItem(page, 'ImageItem', 'slot')).toBeVisible();
  await page.keyboard.press('Control+v');
  await expect(topLevelItems(page)).toHaveCount(2);
  let exported = await download(page, testInfo, 'pasted.simhubdash');
  expect(exported.images('Panel.djson')?.['logo.png']).toEqual(RED);
  await undo(page);
  await expect(topLevelItems(page)).toHaveCount(1);

  await openScreen(page, 'Main');
  await added.dragTo(
    page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Panel screen' }),
  );
  await expect(added).toHaveCount(0);
  exported = await download(page, testInfo, 'moved.simhubdash');
  expect(exported.images('Panel.djson')?.['logo.png']).toEqual(RED);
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

test.describe('on a Retina screen', () => {
  test.use({ deviceScaleFactor: 2 });

  test('an SVG is drawn sharp, and nothing in it runs or loads', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('hostile')) requests.push(request.url());
    });
    page.on('dialog', (dialog) => {
      requests.push(dialog.message());
      void dialog.dismiss();
    });
    await open(page, fixture);
    await dropOnCanvas(page, 200, 100, {
      name: 'hostile.svg',
      bytes: new TextEncoder().encode(hostile),
    });
    // 4 units wide, drawn 200 wide: the edge at 2 units is at 200, and stays an edge. A foreign
    // object keeps the browser from reading the canvas back, so the screen is looked at.
    await expect(selected(page)).toHaveCount(1);
    await page.keyboard.press('Escape');
    const colour = async (x: number, y: number) => {
      const [left, top] = await at(page, x, y);
      const shot = await page.screenshot({ clip: { x: left, y: top, width: 1, height: 1 } });
      return page.evaluate<string>(`(async () => {
        const bytes = Uint8Array.from(atob('${shot.toString('base64')}'), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes]));
        const context = new OffscreenCanvas(1, 1).getContext('2d');
        context.drawImage(bitmap, 0, 0);
        return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)].join();
      })()`);
    };
    await expect.poll(() => colour(197, 80)).toBe('0,255,0');
    await expect.poll(() => colour(203, 80)).toBe('0,0,0');

    // The list's thumbnail loads it too.
    await showImages(page);
    await expect(rows(page)).toContainText('200 × 100');
    await expect(list(page).locator('img')).toHaveJSProperty('complete', true);
    expect(await page.evaluate('window.hacked')).toBeUndefined();
    expect(requests).toEqual([]);
    // The SVG's text is nowhere in the page.
    expect(await page.locator('foreignObject, image, body iframe').count()).toBe(0);
  });
});
