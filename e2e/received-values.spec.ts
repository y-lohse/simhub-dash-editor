import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { treeItem } from './editor';

// A widget item with a refresh limit passing four values: "Value" twice (the second never counts),
// one the widget keeps for itself, and "Wear", which the widget never reads.
const fixture = fileURLToPath(new URL('./fixtures/Received', import.meta.url));
const LONG = 'TheWidgetKeepsThisVeryLongVariableNameToItself';

const panel = (page: Page) =>
  page.getByRole('complementary', { name: 'Properties and test values' });
const cards = (page: Page, name: string) =>
  panel(page)
    .getByRole('group', { name: 'Values received' })
    .getByRole('group', { name, exact: true });
// The whole badge: it, not its text, takes the focus and has the description.
const unused = (card: Locator) => card.locator('.mantine-Badge-root', { hasText: 'Unused' });

let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await treeItem(page, 'WidgetItem', 'dial').click();
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

async function expectOnNameLine(card: Locator, name: string) {
  const nameBox = await card.getByText(name, { exact: true }).boundingBox();
  const label = await unused(card).boundingBox();
  if (nameBox === null || label === null) throw new Error('Not laid out');
  const middle = label.y + label.height / 2;
  expect(middle).toBeGreaterThan(nameBox.y);
  expect(middle).toBeLessThan(nameBox.y + nameBox.height);
  expect(label.x).toBeGreaterThanOrEqual(nameBox.x + nameBox.width);
}

test('"Unused" stands beside the name, its reason in a tooltip', async ({ page }) => {
  // The panel is at its narrowest.
  const counted = cards(page, 'Value').first();
  const repeated = cards(page, 'Value').nth(1);
  const kept = cards(page, LONG);
  const unread = cards(page, 'Wear');
  await expect(unused(unread)).toBeVisible();
  await expect(unused(counted)).toHaveCount(0);
  await expectOnNameLine(repeated, 'Value');
  await expectOnNameLine(kept, LONG);
  await expectOnNameLine(unread, 'Wear');
  // The label is not cut off.
  for (const card of [repeated, kept, unread]) {
    expect(
      await unused(card).evaluate(
        (label: { scrollWidth: number; clientWidth: number }) =>
          label.scrollWidth <= label.clientWidth,
      ),
    ).toBe(true);
  }
  await expect(panel(page)).not.toContainText('never reads');

  const reason = 'The widget uses its own value for this variable.';
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await unused(kept).hover();
  await expect(page.getByRole('tooltip')).toHaveText(reason);
  await expect(unused(kept)).toHaveAccessibleDescription(reason);
  await page.mouse.move(0, 0);
  await expect(page.getByRole('tooltip')).toHaveCount(0);

  // By keyboard: the label is the stop before the card's buttons.
  await repeated.getByText('Value', { exact: true }).click();
  await page.keyboard.press('Tab');
  await expect(unused(repeated)).toBeFocused();
  await expect(page.getByRole('tooltip')).toHaveText('Only the first value of this name counts.');
  await expect(unused(repeated)).toHaveAccessibleDescription(
    'Only the first value of this name counts.',
  );

  // Without a reason to give, it is no stop.
  await expect(unused(unread)).not.toHaveAttribute('tabindex');
});

test('the Properties tab says nothing about refresh limits', async ({ page }) => {
  await expect(cards(page, 'Value').first().getByLabel('Result')).toHaveText('1');
  await expect(panel(page)).not.toContainText(/refresh limit|last frame|not computed yet/i);
});
