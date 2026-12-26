import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { expect, test, type Download, type Page } from '@playwright/test';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { canvas, expectNoConsoleErrors } from './canvas';
import { openTestValues, treeItem } from './editor';

const T = (name: string) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;
const box = (Name: string, Left: number, BackgroundColor: string, more: object = {}) => ({
  $type: T('RectangleItem'),
  Name,
  Left,
  Top: 0,
  Width: 200,
  Height: 480,
  Visible: true,
  BackgroundColor,
  ...more,
});
const formula = (Expression: string) => ({ Mode: 2, Formula: { Expression } });

const RED = '#FFFF0000';
const GREEN = '#FF00FF00';
const BLUE = '#FF0000FF';
const WHITE = '#FFFFFFFF';

// 800 × 480. "Race": a background screen (green, 0 to 200), "speed" (200 to 400), green when driving
// above 100 and else red, "unknown" (400 to 600), which the editor marks on the canvas, and a widget
// (600 to 800, blue). "Garage": "wall" (0 to 200, white).
const dashboard = {
  Variables: {
    DashboardVariables: [
      {
        VariableName: 'N',
        ValueExpression: { Expression: 'if(isnull([variable.N]), 0, [variable.N]) + 1' },
      },
    ],
  },
  BaseWidth: 800,
  BaseHeight: 480,
  BackgroundColor: '#FF000000',
  Screens: [
    {
      Name: 'Garage',
      IdleScreen: true,
      BackgroundColor: '#00FFFFFF',
      Items: [
        box('wall', 0, WHITE),
        {
          $type: T('TextItem'),
          Name: 'count',
          Left: 300,
          Top: 100,
          Width: 300,
          Height: 100,
          Visible: true,
          TextColor: WHITE,
          FontSize: 40,
          Bindings: { Text: formula("'n' + [variable.N]") },
        },
      ],
    },
    {
      Name: 'Race',
      InGameScreen: true,
      BackgroundColor: '#00FFFFFF',
      BackgroundLayerScreenId: 'back',
      Items: [
        box('speed', 200, RED, {
          Bindings: { BackgroundColor: formula(`if([SpeedKmh] > 100, '${GREEN}', '${RED}')`) },
        }),
        { ...box('unknown', 400, WHITE), $type: T('HologramItem') },
        { ...box('dial', 600, '#00FFFFFF'), $type: T('WidgetItem'), FileName: 'Dial.djson' },
      ],
    },
    {
      Name: 'Back',
      ScreenId: 'back',
      IsBackgroundLayer: true,
      BackgroundColor: '#00FFFFFF',
      Items: [box('stripe', 0, GREEN)],
    },
  ],
  Images: [],
};
const dial = {
  BaseWidth: 200,
  BaseHeight: 480,
  BackgroundColor: BLUE,
  Screens: [{ Name: 'Dial', BackgroundColor: BLUE, Items: [] }],
};

const FOLDER = 'Previews\\';
const json = (value: object) => strToU8(JSON.stringify(value));
/** The dashboard as opened; its pictures are no real ones. */
const original: Record<string, Uint8Array> = {
  'Previews.djson': json(dashboard),
  // Laid out as SimHub does.
  'Previews.djson.metadata': strToU8('{\r\n  "Title": "Previews",\r\n  "ScreenCount": 3\r\n}'),
  'Previews.djson.png': strToU8('main as opened'),
  'Previews.djson.00.png': strToU8('garage as opened'),
  'Previews.djson.01.png': strToU8('race as opened'),
  'Previews.djson.02.png': strToU8('of a screen without one'),
  'Previews.djson.carclasses': strToU8('[]'),
  'Dial.djson': json(dial),
};
const PICTURES = ['Previews.djson.png', 'Previews.djson.00.png', 'Previews.djson.01.png'];

const inFolder = (files: Record<string, Uint8Array>) =>
  Object.fromEntries(Object.entries(files).map(([name, bytes]) => [`${FOLDER}${name}`, bytes]));

async function openPrevious(page: Page, files = original) {
  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles({
    name: 'Previews.simhubdash',
    mimeType: 'application/zip',
    buffer: Buffer.from(zipSync(inFolder(files))),
  });
  await expect(canvas(page)).toBeVisible();
  await expect(treeItem(page, 'RectangleItem', 'speed')).toBeVisible();
}

const exportButton = (page: Page) => page.getByRole('button', { name: 'Export to SimHub' });
const screens = (page: Page) => page.getByRole('navigation', { name: 'Screens' });
const itemsOn = (page: Page, name: string) =>
  expect(page.getByRole('heading', { name: `Items on ${name}` })).toBeVisible();
const saved = (page: Page) => expect(page.getByRole('status')).toHaveText('Saved in this browser');

async function filesOf(download: Download): Promise<Record<string, Uint8Array>> {
  const entries = Object.entries(unzipSync(readFileSync(await download.path())));
  return Object.fromEntries(
    entries.map(([name, bytes]) => [name.slice(FOLDER.length), new Uint8Array(bytes)]),
  );
}

async function exportFiles(page: Page): Promise<Record<string, Uint8Array>> {
  const download = page.waitForEvent('download');
  await exportButton(page).click();
  return filesOf(await download);
}

/** Moves the item by a dashboard pixel, which no picture shows. */
async function nudge(page: Page, type: string, name: string) {
  await treeItem(page, type, name).click();
  await page.getByRole('region', { name: 'Canvas' }).focus();
  const left = page.getByRole('textbox', { name: 'Left', exact: true });
  const before = Number(await left.inputValue());
  await left.fill(String(before + 1));
  await left.press('Enter');
  await expect(left).toHaveValue(String(before + 1));
}

/** The size of a picture and its colours at these dashboard points of an 800 × 480 screen. */
async function look(png: Uint8Array | undefined, ...points: [number, number][]) {
  if (png === undefined) throw new Error('No such picture');
  const image = await loadImage(png);
  const { width, height } = image;
  const context = createCanvas(width, height).getContext('2d');
  context.drawImage(image, 0, 0);
  const colours = points.map(([x, y]) =>
    [
      ...context.getImageData(Math.floor((x / 800) * width), Math.floor((y / 480) * height), 1, 1)
        .data,
    ]
      .slice(0, 3)
      .join(),
  );
  return { size: `${String(width)} × ${String(height)}`, colours };
}

const RGB = { red: '255,0,0', green: '0,255,0', blue: '0,0,255', white: '255,255,255' };

expectNoConsoleErrors();

test('a changed dashboard is exported with pictures of its screens as they are now', async ({
  page,
}) => {
  await openPrevious(page);
  await openTestValues(page);
  const speed = page.getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' });
  await speed.fill('150');
  await speed.press('Enter');
  await page.getByRole('tab', { name: 'Properties' }).click();
  // Selected, so that its frame is over the canvas.
  await nudge(page, 'RectangleItem', 'speed');

  const files = await exportFiles(page);
  expect(Object.keys(files).sort()).toEqual(
    Object.keys(original)
      .filter((name) => name !== 'Previews.djson.02.png')
      .sort(),
  );
  // From left to right the background screen, the live colour, nothing for the unknown item (also
  // on its top edge, where the canvas marks it), and the widget.
  const points: [number, number][] = [
    [100, 240],
    [300, 240],
    [500, 240],
    [500, 1],
    [700, 240],
  ];
  const race = [RGB.green, RGB.green, '0,0,0', '0,0,0', RGB.blue];
  expect(await look(files['Previews.djson.png'], ...points)).toEqual({
    size: '500 × 300',
    colours: race,
  });
  expect(await look(files['Previews.djson.01.png'], ...points)).toEqual({
    size: '167 × 100',
    colours: race,
  });
  expect(await look(files['Previews.djson.00.png'], [100, 240], [700, 240])).toEqual({
    size: '167 × 100',
    colours: [RGB.white, '0,0,0'],
  });
});

/**
 * Shows the 800 × 480 dashboard at one canvas pixel per dashboard pixel, the size a picture is
 * scaled down from: the room around a fitted dashboard is 16 pixels on each side.
 */
async function showAtFullSize(page: Page) {
  const width = 1600;
  const height = 900;
  await page.setViewportSize({ width, height });
  const area = canvas(page).locator('..');
  const areaHeight = async () => (await area.boundingBox())?.height ?? 0;
  await expect.poll(areaHeight).toBeGreaterThan(512);
  await page.setViewportSize({ width, height: height - (await areaHeight()) + 512 });
  await expect(canvas(page)).toHaveAttribute('width', '800');
  await expect(canvas(page)).toHaveAttribute('height', '480');
}

/** The canvas scaled to `width` × `height` as a picture is, as a PNG. */
async function canvasAt(page: Page, width: number, height: number): Promise<Uint8Array> {
  const url = await page.evaluate<string>(`(() => {
    const small = document.createElement('canvas');
    small.width = ${String(width)};
    small.height = ${String(height)};
    const context = small.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(document.querySelector('[aria-label="Screen preview"]'), 0, 0, small.width, small.height);
    return small.toDataURL('image/png');
  })()`);
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
}

async function pixels(png: Uint8Array) {
  const image = await loadImage(png);
  const { width, height } = image;
  const context = createCanvas(width, height).getContext('2d');
  context.drawImage(image, 0, 0);
  return { width, height, data: context.getImageData(0, 0, width, height).data };
}

/** How many pixels of two pictures of one size have a channel more than `by` apart. */
async function differing(first: Uint8Array, second: Uint8Array, by: number): Promise<number> {
  const [a, b] = await Promise.all([pixels(first), pixels(second)]);
  expect([a.width, a.height]).toEqual([b.width, b.height]);
  let count = 0;
  for (let at = 0; at < a.data.length; at += 4) {
    if ([0, 1, 2, 3].some((c) => Math.abs((a.data[at + c] ?? 0) - (b.data[at + c] ?? 0)) > by)) {
      count += 1;
    }
  }
  return count;
}

test('the main picture shows what the canvas shows with the same test values', async ({ page }) => {
  const speed = '[DataCorePlugin.GameData.SpeedKmh]';
  const text = (Name: string, Top: number, Text: object) => ({
    $type: T('TextItem'),
    Name,
    Left: 240,
    Top,
    Width: 340,
    Height: 110,
    Visible: true,
    TextColor: '#FFFFFF00',
    FontSize: 80,
    ...Text,
  });
  const [garage, race, back] = dashboard.Screens;
  const changed = {
    ...dashboard,
    // Nothing that changes with time, and nothing the canvas marks but the pictures leave out.
    Variables: {},
    Screens: [
      garage,
      {
        ...race,
        Items: [
          box('speed', 200, RED, {
            Bindings: {
              BackgroundColor: formula(`if(${speed} > 100, '${GREEN}', '${RED}')`),
              Width: formula(speed),
            },
          }),
          { ...box('lamp', 420, '#00FFFFFF'), $type: T('EllipseItem'), FillColor: WHITE },
          text('readout', 320, { Bindings: { Text: formula(`'km/h ' + ${speed}`) } }),
          { ...box('dial', 640, '#00FFFFFF'), $type: T('WidgetItem'), FileName: 'Dial.djson' },
        ],
      },
      back,
    ],
  };
  await openPrevious(page, { ...original, 'Previews.djson': json(changed) });
  await openTestValues(page);
  const value = page.getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' });
  await value.fill('150');
  await value.press('Enter');
  await page.getByRole('tab', { name: 'Properties' }).click();
  // A change, without which the pictures as opened are exported.
  await nudge(page, 'EllipseItem', 'lamp');
  await showAtFullSize(page);

  const picture = (await exportFiles(page))['Previews.djson.png'];
  if (picture === undefined) throw new Error('No main picture');
  const drawn = await canvasAt(page, 500, 300);
  // One browser draws both from 800 × 480 pixels, and they have been found equal. But one canvas
  // is on the page and the other is not, so a machine may round anti-aliased edges differently:
  // by a few levels of 255, on the edges only. Hence 8 levels, and 50 pixels of 150,000, which is
  // less than one other digit in the text would change.
  expect(await differing(picture, drawn, 8)).toBeLessThanOrEqual(50);
});

test('pictures follow the places of the screens', async ({ page }) => {
  await openPrevious(page);
  await screens(page)
    .getByRole('button', { name: 'Garage', exact: true })
    .click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await expect(screens(page).getByRole('button', { name: 'Garage', exact: true })).toHaveCount(0);

  const files = await exportFiles(page);
  expect(Object.keys(files).filter((name) => name.endsWith('.png'))).toEqual([
    'Previews.djson.png',
    'Previews.djson.00.png',
  ]);
  expect((await look(files['Previews.djson.00.png'], [700, 240])).colours).toEqual([RGB.blue]);
});

test('pictures show a renamed widget, and a deleted one leaves none behind', async ({ page }) => {
  // SimHub writes none for widgets, but a file may have them.
  await openPrevious(page, {
    ...original,
    'Dial.djson.png': strToU8('dial'),
    'Dial.djson.00.png': strToU8('dial'),
  });
  const action = async (file: string, name: string) => {
    await screens(page)
      .getByRole('button', { name: `Actions for ${file}` })
      .click();
    await page.getByRole('menuitem', { name }).click();
  };
  const widget = (name: string) => screens(page).getByRole('button', { name, exact: true });
  const pictures = (files: Record<string, Uint8Array>) =>
    Object.keys(files)
      .filter((name) => name.endsWith('.png'))
      .sort();

  await action('Dial.djson', 'Rename');
  const field = page.getByRole('textbox', { name: 'Name of Dial.djson' });
  await expect(field).toBeFocused();
  await field.fill('Clock');
  await field.press('Enter');
  await expect(widget('Clock.djson')).toBeVisible();
  // Opens the copy, so the canvas shows no screen of the dashboard.
  await action('Clock.djson', 'Duplicate');
  await expect(widget('Clock 2.djson')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Opened widget' })).toBeVisible();

  let files = await exportFiles(page);
  expect(Object.keys(files)).toEqual(expect.arrayContaining(['Clock.djson', 'Clock 2.djson']));
  expect(pictures(files)).toEqual(PICTURES.toSorted());
  expect((await look(files['Previews.djson.png'], [100, 240], [700, 240])).colours).toEqual([
    RGB.green,
    RGB.blue,
  ]);

  await action('Clock.djson', 'Delete');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(widget('Clock.djson')).toHaveCount(0);
  files = await exportFiles(page);
  expect(pictures(files)).toEqual(PICTURES.toSorted());
  expect((await look(files['Previews.djson.png'], [100, 240], [700, 240])).colours).toEqual([
    RGB.green,
    '0,0,0',
  ]);
});

test('a dashboard nobody changed is exported with every file as it was opened', async ({
  page,
}) => {
  await openPrevious(page);
  // Everything but an edit.
  await openTestValues(page);
  const speed = page.getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' });
  await speed.fill('150');
  await speed.press('Enter');
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await screens(page).getByRole('button', { name: 'Garage', exact: true }).click();
  await itemsOn(page, 'Garage');
  await page.getByText('Static', { exact: true }).click();
  expect(await exportFiles(page)).toEqual(original);
});

test('undoing back to the opened version brings its pictures back', async ({ page }) => {
  await openPrevious(page);
  await nudge(page, 'RectangleItem', 'speed');
  expect((await exportFiles(page))['Previews.djson.png']).not.toEqual(
    original['Previews.djson.png'],
  );
  await page.getByRole('region', { name: 'Canvas' }).click({ position: { x: 20, y: 20 } });
  await page.keyboard.press('ControlOrMeta+z');
  await treeItem(page, 'RectangleItem', 'speed').click();
  await expect(page.getByRole('textbox', { name: 'Left', exact: true })).toHaveValue('200');
  expect(await exportFiles(page)).toEqual(original);
});

test('saving in the browser makes no pictures, and an export after a reload does', async ({
  page,
}) => {
  await openPrevious(page);
  await nudge(page, 'RectangleItem', 'speed');
  await exportFiles(page);
  await saved(page);
  const stored = await page.evaluate<string>(`new Promise((done, failed) => {
    const opening = indexedDB.open('simhub-dash-editor');
    opening.onerror = failed;
    opening.onsuccess = () => {
      const reading = opening.result.transaction('dashboard').objectStore('dashboard').get('open');
      reading.onerror = failed;
      reading.onsuccess = () => {
        const file = reading.result.files.find(({ path }) => path === 'Previews.djson.png');
        opening.result.close();
        done(new TextDecoder().decode(file.bytes));
      };
    };
  })`);
  expect(stored).toBe('main as opened');

  // Exported, but the pictures it keeps are from before the edit.
  await page.reload();
  await expect(treeItem(page, 'RectangleItem', 'speed')).toBeVisible();
  const files = await exportFiles(page);
  expect((await look(files['Previews.djson.png'], [100, 240])).colours).toEqual([RGB.green]);
});

test('an export is saved as such before the download starts, so the page can be left then', async ({
  page,
}) => {
  await page.addInitScript(`
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (record, ...rest) {
      window.unexported = record.unexported;
      return put.call(this, record, ...rest);
    };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      window.unexportedAtDownload = window.unexported;
      click.call(this);
    };
  `);
  await openPrevious(page);
  await nudge(page, 'RectangleItem', 'speed');
  await saved(page);
  expect(await page.evaluate('window.unexported')).toBe(true);
  await exportFiles(page);
  expect(await page.evaluate('window.unexportedAtDownload')).toBe(false);
});

test('clicking twice makes one file', async ({ page }) => {
  const downloads: Download[] = [];
  page.on('download', (download) => downloads.push(download));
  await openPrevious(page);
  await nudge(page, 'RectangleItem', 'speed');
  await exportButton(page).dblclick();
  await expect.poll(() => downloads.length).toBe(1);
  // The next one starts only once the first has ended, and would come after a second file of it.
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.keyboard.press('Escape');
  await exportFiles(page);
  expect(downloads).toHaveLength(2);
});

test('a picture that cannot be made is left out, and the user is told', async ({ page }) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">
    <foreignObject width="10" height="10"><p xmlns="http://www.w3.org/1999/xhtml">x</p></foreignObject>
  </svg>`;
  const [garage, ...others] = dashboard.Screens;
  const changed = {
    ...dashboard,
    Screens: [{ ...garage, Background: 'foreign' }, ...others],
    Images: [{ Name: 'foreign', Extension: '.svg' }],
  };
  await openPrevious(page, {
    ...original,
    'Previews.djson': json(changed),
    'Previews.djson.ressources': zipSync({ 'foreign.svg': strToU8(svg) }),
  });
  await nudge(page, 'RectangleItem', 'speed');
  const files = await exportFiles(page);
  expect(Object.keys(files).filter((name) => name.endsWith('.png'))).toEqual([
    'Previews.djson.png',
    'Previews.djson.01.png',
  ]);
  expect((await look(files['Previews.djson.01.png'], [100, 240])).colours).toEqual([RGB.green]);
  const notice = page.getByRole('alert').filter({ hasText: 'preview picture' });
  await expect(notice).toHaveText(
    'The preview picture of “Garage” could not be made. The dashboard was exported without it.',
  );
  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);
});

test('a new dashboard gets pictures', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New dashboard…' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Fresh');
  await page.getByRole('textbox', { name: 'Width' }).fill('800');
  await page.getByRole('textbox', { name: 'Height' }).fill('480');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(canvas(page)).toBeVisible();
  const download = page.waitForEvent('download');
  await exportButton(page).click();
  const entries = Object.keys(unzipSync(readFileSync(await (await download).path())));
  expect(entries.sort()).toEqual(
    ['.djson', '.djson.00.png', '.djson.metadata', '.djson.png'].map(
      (suffix) => `Fresh\\Fresh${suffix}`,
    ),
  );
});

test('exporting from the question goes on to the other dashboard', async ({ page }) => {
  await openPrevious(page);
  await nudge(page, 'RectangleItem', 'speed');
  await page.getByLabel('Open a .simhubdash file').setInputFiles({
    name: 'Previews.simhubdash',
    mimeType: 'application/zip',
    buffer: Buffer.from(zipSync(inFolder(original))),
  });
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export and open' }).click();
  const files = await filesOf(await download);
  expect(PICTURES.every((name) => name in files)).toBe(true);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await treeItem(page, 'RectangleItem', 'speed').click();
  await expect(page.getByRole('textbox', { name: 'Left', exact: true })).toHaveValue('200');
});
