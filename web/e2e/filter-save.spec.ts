import { expect, test } from '@playwright/test';
import { applyFilters } from './filters';

test.use({ serviceWorkers: 'block' });

test('refused filter saves report the failure without blocking practice and recover on a successful update', async ({ page }) => {
  await page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) => route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }));
  await page.addInitScript(() => {
    const state = window as unknown as { denyPositionWrites: boolean };
    state.denyPositionWrites = sessionStorage.getItem('allowPositionWrites') !== 'true';
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'fas:sayback:position' && state.denyPositionWrites) throw new DOMException('Storage unavailable', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await page.goto('/');
  const feedback = page.getByTestId('position-save-error');
  await expect(feedback).toHaveText('Could not save your filters and place on this device. They still work for this visit.');
  await page.getByRole('button', { name: /^Filters/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Filters' });
  await expect(sheet.getByRole('button', { name: /Apply|Save/ })).toHaveCount(0);
  await sheet.getByRole('group', { name: 'Topic', exact: true }).getByRole('button', { name: 'Food and drink', exact: true }).click();
  await sheet.getByRole('group', { name: 'Type' }).getByRole('button', { name: 'word', exact: true }).click();
  await sheet.getByRole('button', { name: 'Close filters' }).click();
  await expect(page.locator('.card .english .say')).toHaveText('Water');
  await expect(feedback).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('fas:sayback:position'))).toBeNull();

  await page.evaluate(() => {
    (window as unknown as { denyPositionWrites: boolean }).denyPositionWrites = false;
    sessionStorage.setItem('allowPositionWrites', 'true');
  });
  await applyFilters(page, { difficulty: 'beginner' });
  await expect(feedback).toHaveCount(0);
  await expect(page.locator('.card .english .say')).toHaveText('Water');
  await page.reload();
  await expect(feedback).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Filters, 3 active' })).toBeVisible();
  await expect(page.locator('.card .english .say')).toHaveText('Water');
});
