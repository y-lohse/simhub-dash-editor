import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openProblems, openTestValues } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/Leaderboard', import.meta.url));

// The fixture is 800 × 480: a text bound to drivername(1) at y 20–120 and one bound to
// getplayerleaderboardposition() at y 150–250, both 760 wide from x 20.

/** A digest of the canvas pixels in a region given in dashboard base pixels. */
const regionDigest = (page: Page, left: number, top: number, width: number, height: number) =>
  page.evaluate(`(() => {
    const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
    if (canvas === null || canvas.width < 2) return 'not drawn';
    const scale = canvas.width / 800;
    const data = canvas.getContext('2d').getImageData(
      ${String(left)} * scale, ${String(top)} * scale, ${String(width)} * scale, ${String(height)} * scale,
    ).data;
    let hash = 0;
    let ink = 0;
    for (let i = 0; i < data.length; i++) {
      hash = (hash * 31 + data[i]) | 0;
      if (i % 4 === 0 && data[i] > 128) ink++;
    }
    return ink + ':' + hash;
  })()`);

const leaderName = (page: Page) => regionDigest(page, 20, 20, 760, 100);
const playerPosition = (page: Page) => regionDigest(page, 20, 150, 760, 100);

const panel = (page: Page) =>
  page.getByRole('complementary', { name: 'Properties and test values' });
const cars = (page: Page) => panel(page).getByRole('table', { name: 'Cars' });
const carRow = (page: Page, name: RegExp) => cars(page).getByRole('row', { name });
const carFields = (page: Page) => panel(page).getByRole('group', { name: 'Car fields' });

async function openCars(page: Page) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  const ink = async (digest: Promise<unknown>) => Number(String(await digest).split(':')[0]);
  await expect.poll(() => ink(leaderName(page))).toBeGreaterThan(0);
  await expect.poll(() => ink(playerPosition(page))).toBeGreaterThan(0);
  await openTestValues(page);
  await panel(page).getByRole('tab', { name: 'Cars' }).click();
}

test('lists the generated field with the player highlighted', async ({ page }) => {
  await openCars(page);
  await expect(cars(page).getByRole('row')).toHaveCount(7);
  await expect(cars(page).getByRole('row').nth(1)).toContainText(
    /^1Maya ReedLMP2\d+:\d\d\.\d{3}\d+:\d\d\.\d{3}—No$/,
  );
  await expect(cars(page).locator('tr[data-player]')).toHaveCount(1);
  await expect(cars(page).locator('tr[data-player]')).toContainText('Alex Cruz');
  await openProblems(page);
  await expect(
    page.getByRole('region', { name: 'Formula problems' }).getByRole('heading'),
  ).toHaveText('Formula problems (0)');
});

test("editing car 1's name changes the canvas", async ({ page }) => {
  await openCars(page);
  const before = await leaderName(page);
  await carRow(page, /Maya Reed/).click();
  await carFields(page).getByRole('textbox', { name: 'Name', exact: true }).fill('Zed');
  await expect(carRow(page, /Zed/)).toBeVisible();
  await expect.poll(() => leaderName(page)).not.toBe(before);
});

test("moving a car to position 1 changes the leader's name", async ({ page }) => {
  await openCars(page);
  const before = await leaderName(page);
  await carRow(page, /Nora Fox/).click();
  await carFields(page).getByRole('combobox', { name: 'Position' }).selectOption('1');
  await expect(cars(page).getByRole('row').nth(1)).toContainText('Nora Fox');
  await expect.poll(() => leaderName(page)).not.toBe(before);
});

test('making another car the player changes the position text', async ({ page }) => {
  await openCars(page);
  const before = await playerPosition(page);
  await carRow(page, /Leon Park/).click();
  await carFields(page).getByRole('button', { name: 'Make player' }).click();
  await expect(cars(page).locator('tr[data-player]')).toContainText('Leon Park');
  await expect(
    carFields(page).getByRole('button', { name: 'This car is the player' }),
  ).toBeVisible();
  await expect.poll(() => playerPosition(page)).not.toBe(before);
});

test('adds, removes and regenerates cars', async ({ page }) => {
  await openCars(page);
  await panel(page).getByRole('button', { name: 'Add a car' }).click();
  await expect(cars(page).getByRole('row')).toHaveCount(8);
  await expect(carFields(page).getByRole('heading')).toHaveText('Car 7: Car 7');

  await carRow(page, /Maya Reed/).click();
  await carFields(page).getByRole('button', { name: 'Remove car' }).click();
  await expect(cars(page).getByRole('row')).toHaveCount(7);
  await expect(cars(page).getByRole('row').nth(1)).toContainText(/^1Leon Park/);

  await panel(page).getByRole('button', { name: 'Regenerate field' }).click();
  await expect(cars(page).getByRole('row')).toHaveCount(7);
  await expect(cars(page).getByRole('row').nth(1)).toContainText(/^1Maya Reed/);
});

test('opening a dashboard starts from a generated field again', async ({ page }) => {
  await openCars(page);
  await carRow(page, /Maya Reed/).click();
  await carFields(page).getByRole('textbox', { name: 'Name', exact: true }).fill('Zed');
  await expect(carRow(page, /Zed/)).toBeVisible();
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  // The new dashboard starts on Properties again, which shows that it replaced the first one.
  await expect(panel(page).getByRole('tab', { name: 'Properties' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await openTestValues(page);
  await panel(page).getByRole('tab', { name: 'Cars' }).click();
  await expect(carRow(page, /Maya Reed/)).toBeVisible();
  await expect(carRow(page, /Zed/)).toHaveCount(0);
});

test('times are edited as m:ss.fff', async ({ page }) => {
  await openCars(page);
  await carRow(page, /Maya Reed/).click();
  const best = carFields(page).getByRole('textbox', { name: 'Best lap', exact: true });
  await best.fill('1:2');
  await expect(carFields(page)).toContainText('Use m:ss.fff');
  await best.fill('1:23.456');
  await expect(carFields(page)).not.toContainText('Use m:ss.fff');
  await expect(carRow(page, /Maya Reed/)).toContainText('1:23.456');
});

test('the panel collapses, expands and drags wider', async ({ page }) => {
  await openCars(page);
  await carRow(page, /Maya Reed/).click();
  const tab = panel(page).getByRole('tab', { name: 'Cars' });
  await panel(page).getByRole('button', { name: 'Collapse properties and test values' }).click();
  await expect(tab).toBeHidden();
  await panel(page).getByRole('button', { name: 'Expand properties and test values' }).click();
  await expect(tab).toBeVisible();
  // Collapsing keeps the panel as it was.
  await expect(carFields(page)).toBeVisible();

  const width = async () => (await panel(page).boundingBox())?.width ?? 0;
  expect(await width()).toBeCloseTo(380, 0);
  const edge = panel(page).getByRole('separator', { name: 'Resize properties and test values' });
  const box = await edge.boundingBox();
  if (box === null) throw new Error('The resize edge is not laid out');
  await page.mouse.move(box.x + box.width / 2, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 120, box.y + 20, { steps: 5 });
  await page.mouse.up();
  expect(await width()).toBeCloseTo(500, 0);
});
