import { expect, test } from '@playwright/test';
import { applyFilters } from './filters';

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
  await page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) => route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }));
  await page.addInitScript(() => {
    if (!localStorage.getItem('fas:sayback:played')) localStorage.setItem('fas:sayback:played', JSON.stringify([
      { id: 'hello', at: 1700000005000 }, { id: 'doctor-2', at: 1700000004000 },
      { id: 'hello', at: 1700000003000 }, { id: 'own_saved', at: 1700000002000 },
      { id: 'retired-card', at: 1700000001000 },
    ]));
    if (!localStorage.getItem('fas:sayback:myPhrases')) localStorage.setItem('fas:sayback:myPhrases', JSON.stringify([
      { id: 'own_saved', en: 'My saved phrase', zh: '我的句子', pinyin: 'wǒ de jùzi', topic: 'my-phrases', difficulty: '', type: 'phrase' },
    ]));
  });
});

test('History stars save cards for later, synchronize repeated entries, and survive clearing History', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/history');
  const rows = page.getByTestId('played').locator('li');
  await expect(rows).toHaveCount(5);
  const hello = rows.nth(0).getByRole('button', { name: 'Add to favorites', exact: true });
  const box = (await hello.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await hello.focus();
  await page.keyboard.press('Enter');
  for (const i of [0, 2]) await expect(rows.nth(i).getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await rows.nth(1).getByRole('button', { name: 'Add to favorites' }).click();
  await rows.nth(3).getByRole('button', { name: 'Add to favorites' }).click();
  // A retired card remains readable history, without a nonfunctional favorite action.
  await expect(rows.nth(4)).toContainText('retired-card');
  await expect(rows.nth(4).getByRole('button')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/history-favorites-mobile.png' });
  await page.reload();
  await expect(rows.getByRole('button', { name: 'Remove from favorites' })).toHaveCount(4);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Practice' }).click();
  await applyFilters(page, { topic: 'Favorites' });
  await expect(page.getByTestId('topbar-progress')).toHaveText('1/3');
  await expect(page.locator('.practice ol')).toContainText('My saved phrase');
  await expect(page.locator('.practice ol')).toContainText('I have a headache and a slight fever');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'History' }).click();
  await rows.nth(2).getByRole('button', { name: 'Remove from favorites', exact: true }).click();
  for (const i of [0, 2]) await expect(rows.nth(i).getByRole('button')).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(rows.nth(0).getByRole('button')).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Clear history', exact: true }).click();
  await expect(page.getByText('Nothing played yet.')).toBeVisible();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Practice' }).click();
  await expect(page.getByTestId('topbar-progress')).toHaveText('1/2');
  await expect(page.locator('.practice ol')).not.toContainText('Hello');
  await expect(page.locator('.practice ol')).toContainText('My saved phrase');
});

test('a refused favorite write in History reports an error without changing any star', async ({ page }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'fas:sayback:favorites') throw new DOMException('Storage unavailable', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await page.goto('/history');
  const first = page.getByTestId('played').locator('li').first().getByRole('button');
  await first.click();
  await expect(page.getByText('Could not save favorites on this device. Please try again.', { exact: true })).toBeVisible();
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => localStorage.getItem('fas:sayback:favorites'))).toBeNull();
});
