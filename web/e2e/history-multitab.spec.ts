import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ context }) => {
  await context.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) => route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }));
});

const navigate = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click();
const historyRows = (page: Page) => page.getByTestId('played').locator('li');

test('two tabs keep each other’s plays and cannot resurrect cleared History', async ({ page, context }) => {
  const other = await context.newPage();
  await page.goto('/');
  await other.goto('/');
  // Both documents acquire their own History snapshot as the learner plays different cards.
  await page.locator('.practice ol li button').nth(0).click(); // Hello
  await other.locator('.practice ol li button').nth(1).click(); // Good morning
  await page.locator('.practice ol li button').nth(2).click(); // Good evening
  await navigate(page, 'History');
  await expect(historyRows(page)).toHaveCount(3);
  await expect(historyRows(page).nth(0)).toContainText('Good evening');
  await expect(historyRows(page).nth(1)).toContainText('Good morning');
  await expect(historyRows(page).nth(2)).toContainText('Hello');

  await navigate(other, 'History');
  await other.getByRole('button', { name: 'Clear history', exact: true }).click();
  await expect(other.getByText('Nothing played yet.')).toBeVisible();
  await navigate(page, 'Practice');
  await page.locator('.practice ol li button').nth(1).click(); // Goodbye, after the current Good evening
  await expect(page.locator('.card .english .say')).toHaveText('Goodbye');
  await navigate(page, 'History');
  await expect(historyRows(page)).toHaveCount(1);
  await expect(historyRows(page)).toContainText('Goodbye');

  // Merely revisiting History also reads the other tab’s latest plays, without another local recording.
  await navigate(other, 'Practice');
  await navigate(other, 'History');
  await expect(historyRows(other)).toHaveCount(1);
  await expect(historyRows(other)).toContainText('Goodbye');
});
