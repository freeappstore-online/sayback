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

test('on a phone the top bar has the Practice tab, Filters and Settings, and keeps the queue position', async ({ page }) => {
  await page.goto('/');
  const header = page.locator('header');
  const box = (await header.boundingBox())!;
  expect(box.y).toBe(0);
  expect(box.height).toBeLessThan(70); // one row
  await expect(tabs(page).getByRole('link')).toHaveText(['Practice', 'My phrases', 'History']);
  await expect(tabs(page).getByRole('link', { name: 'Practice' })).toHaveAttribute('aria-current', 'page');
  const profile = header.getByRole('link', { name: 'Settings', exact: true });
  for (const target of [tabs(page).getByRole('link', { name: 'Practice' }), header.getByRole('button', { name: 'Filters', exact: true }), profile]) {
    await expect(target).toBeVisible();
    expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  // Playback is not in the top bar on a phone.
  await expect(header.getByRole('group', { name: 'Playback' })).toHaveCount(0);

  await page.locator('ol li button').nth(2).click();
  const english = await page.locator('.card .english').textContent();
  await profile.click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(tabs(page).getByRole('link', { name: 'Practice' })).not.toHaveAttribute('aria-current', 'page');
  await page.screenshot({ path: 'test-results/tabs-390-profile.png' });

  // Keyboard: focus the Practice tab and press Enter.
  await tabs(page).getByRole('link', { name: 'Practice' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.card .english')).toHaveText(english!);
  await expect(page.getByTestId('topbar-progress')).toHaveText(/^3\//);
});

test('on a wide screen the tabs are inline in the header and Settings is the avatar', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto('/');
  const bar = tabs(page);
  expect((await bar.boundingBox())!.y).toBeLessThan(100);
  await expect(bar.getByRole('link', { name: 'Practice' })).toHaveAttribute('aria-current', 'page');
  await expect(bar.getByRole('link', { name: 'Settings' })).toBeHidden();
});
