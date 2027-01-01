// What the specs that work on the canvas share.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';

/** Fails a test of the file that calls it when the browser console shows an error. */
export function expectNoConsoleErrors() {
  let errors: string[];
  test.beforeEach(({ page }) => {
    errors = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(error.message));
  });
  test.afterEach(() => {
    expect(errors).toEqual([]);
  });
}

export const canvas = (page: Page) => page.getByRole('img', { name: 'Screen preview' });
export const selected = (page: Page) => page.getByTestId('selected-outline');
export async function open(page: Page, folder: string) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(folder);
  await expect.poll(async () => (await canvas(page).boundingBox())?.width).toBeGreaterThan(400);
}

export const frame = (page: Page) =>
  page.evaluate('new Promise((done) => requestAnimationFrame(() => setTimeout(done)))');

/** The colour of the screen preview at a point of an 800 × 480 dashboard, as `rrggbb`. */
export const pixel = (page: Page, x: number, y: number) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
    if (canvas === null) return '';
    const scale = canvas.width / 800;
    const data = canvas.getContext('2d')
      .getImageData(Math.round(${String(x)} * scale), Math.round(${String(y)} * scale), 1, 1).data;
    return [...data.slice(0, 3)].map((c) => c.toString(16).padStart(2, '0')).join('');
  })()`);

/** The red channel at the centre of the screen canvas; -1 before a draw. */
export const centreRed = async (page: Page) =>
  Number(
    await page.evaluate(`(() => {
      const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
      if (canvas === null || canvas.width < 2) return -1;
      const pixel = canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1);
      return pixel.data[0];
    })()`),
  );

/** The canvas pixels of the row from y 20 to 120 of an 800 × 480 dashboard. */
export const topRow = (page: Page) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('[aria-label="Screen preview"]');
    if (canvas === null || canvas.width <= 300) return 'none';
    const ratio = canvas.width / 800;
    const row = document.createElement('canvas');
    row.width = 760;
    row.height = 100;
    row.getContext('2d').drawImage(
      canvas, 20 * ratio, 20 * ratio, 760 * ratio, 100 * ratio, 0, 0, 760, 100);
    return row.toDataURL();
  })()`);

/** Where a dashboard point of an 800 × 480 screen is on the page, while all of it is in view. */
export async function at(page: Page, x: number, y: number): Promise<[number, number]> {
  await frame(page);
  const box = await canvas(page).boundingBox();
  if (box === null) throw new Error('Not laid out');
  return [box.x + (x / 800) * box.width, box.y + (y / 480) * box.height];
}

export async function click(page: Page, x: number, y: number) {
  await page.mouse.click(...(await at(page, x, y)));
}

export async function press(page: Page, x: number, y: number) {
  await page.mouse.move(...(await at(page, x, y)));
  await page.mouse.down();
}

export async function moveTo(page: Page, x: number, y: number) {
  await page.mouse.move(...(await at(page, x, y)), { steps: 5 });
}

export async function drag(page: Page, from: [number, number], to: [number, number]) {
  await press(page, ...from);
  await moveTo(page, ...to);
  await page.mouse.up();
}

export async function keys(page: Page, ...pressed: string[]) {
  for (const key of pressed) await page.keyboard.press(key);
}

/** The first selected outline's corners, in CSS pixels of the canvas area. */
export async function corners(page: Page): Promise<[number, number][]> {
  await frame(page);
  await frame(page);
  const points = await selected(page).first().getAttribute('points');
  if (points === null) throw new Error('No outline');
  return points.split(' ').map((point) => {
    const [x = NaN, y = NaN] = point.split(',').map(Number);
    return [x, y];
  });
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

/** The item named `name` in a dashboard's JSON text, at any depth. */
export function itemIn(djson: string, name: string): Json {
  const find = (value: unknown): Json | undefined => {
    if (!isObject(value)) return undefined;
    if (value['Name'] === name && '$type' in value) return value;
    return Object.values(value)
      .map(find)
      .find((found) => found !== undefined);
  };
  const found = find(JSON.parse(djson.replace(/^\uFEFF/, '')));
  if (found === undefined) throw new Error(`No item ${name}`);
  return found;
}

export async function exported(page: Page, file: string): Promise<string> {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export/ }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  const name = Object.keys(files).find((entry) => entry.endsWith(file));
  const bytes = name === undefined ? undefined : files[name];
  if (bytes === undefined) throw new Error(`No ${file} in the export`);
  return strFromU8(bytes);
}
