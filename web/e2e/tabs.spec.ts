import { test, expect } from '@playwright/test';

test.beforeEach(({ page }) =>
  page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) =>
    route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }),
  ),
);
test.use({ viewport: { width: 390, height: 844 } });

const tabs = (page: import('@playwright/test').Page) => page.getByRole('navigation', { name: 'Main' });

test('the practice screen opens on the now-playing card, with no hero text', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.card')).toBeVisible();
  for (const text of ['OFFLINE PHRASE PRACTICE', 'Listen, think, and say it back.']) await expect(page.getByText(text)).toHaveCount(0);
  await expect(page.locator('.practice h1')).toHaveCount(0);
  await expect(page.getByText('RECORDED AUDIO')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/tabs-390-practice.png' });
});

test('the tab bar sits at the bottom on a phone, marks the current tab and keeps the queue position', async ({ page }) => {
  await page.goto('/');
  const bar = tabs(page);
  const box = (await bar.boundingBox())!;
  expect(box.y + box.height).toBeCloseTo(844, 0);
  await expect(bar.getByRole('link')).toHaveText(['Practice', 'Profile']);
  for (const link of await bar.getByRole('link').all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(bar.getByRole('link', { name: 'Practice' })).toHaveAttribute('aria-current', 'page');

  await page.locator('ol li button').nth(2).click();
  const english = await page.locator('.card .english').textContent();
  await bar.getByRole('link', { name: 'Profile' }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(bar.getByRole('link', { name: 'Profile' })).toHaveAttribute('aria-current', 'page');
  await expect(bar.getByRole('link', { name: 'Practice' })).not.toHaveAttribute('aria-current', 'page');
  await page.screenshot({ path: 'test-results/tabs-390-profile.png' });

  // Keyboard: focus the Practice tab and press Enter.
  await bar.getByRole('link', { name: 'Practice' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.card .english')).toHaveText(english!);
  await expect(page.getByTestId('topbar-progress')).toHaveText(/^3\//);
});

test('on a wide screen the tabs are inline in the header and Profile is the avatar', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto('/');
  const bar = tabs(page);
  expect((await bar.boundingBox())!.y).toBeLessThan(100);
  await expect(bar.getByRole('link', { name: 'Practice' })).toHaveAttribute('aria-current', 'page');
  await expect(bar.getByRole('link', { name: 'Profile' })).toBeHidden();
});
