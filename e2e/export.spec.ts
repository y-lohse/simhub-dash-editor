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
const inFolder = (files: Record<string, Uint8Array>) =>
  Object.fromEntries(Object.entries(files).map(([name, bytes]) => [`${FOLDER}${name}`, bytes]));

async function openPrevious(page: Page) {
  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles({
    name: 'Previews.simhubdash',
    mimeType: 'application/zip',
    buffer: Buffer.from(zipSync(inFolder(original))),
  });
  await expect(canvas(page)).toBeVisible();
  await expect(treeItem(page, 'RectangleItem', 'speed')).toBeVisible();
}

const exportButton = (page: Page) => page.getByRole('button', { name: 'Export to SimHub' });
async function filesOf(download: Download): Promise<Record<string, Uint8Array>> {
  const entries = Object.entries(unzipSync(readFileSync(await download.path())));
  return Object.fromEntries(
    entries.map(([name, bytes]) => [name.slice(FOLDER.length), new Uint8Array(bytes)]),
  );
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

test('a changed dashboard is exported with pictures of its screens and opens again', async ({
  page,
  browser,
}, testInfo) => {
  await openPrevious(page);
  await openTestValues(page);
  const speed = page.getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' });
  await speed.fill('150');
  await speed.press('Enter');
  await page.getByRole('tab', { name: 'Properties' }).click();
  const untouched = page.waitForEvent('download');
  await exportButton(page).click();
  expect(await filesOf(await untouched)).toEqual(original);

  // Selected, so that its frame is over the canvas.
  await nudge(page, 'RectangleItem', 'speed');

  const download = page.waitForEvent('download');
  await exportButton(page).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Previews.simhubdash');
  const files = await filesOf(file);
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

  const path = testInfo.outputPath(file.suggestedFilename());
  await file.saveAs(path);
  // A fresh tab with no stored dashboard cannot show the change from the original session.
  const fresh = await browser.newPage();
  try {
    await fresh.goto(page.url());
    await fresh.getByLabel('Open a .simhubdash file').setInputFiles(path);
    await treeItem(fresh, 'RectangleItem', 'speed').click();
    await expect(fresh.getByRole('textbox', { name: 'Left', exact: true })).toHaveValue('201');
  } finally {
    await fresh.close();
  }
});
