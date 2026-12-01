import { test, expect } from '@playwright/test';
import { applyFilters } from './filters';

// sayback#30: the Audio filter. The service worker is blocked so the manifest routes apply.
test.use({ serviceWorkers: 'block' });
const cors = { 'access-control-allow-origin': '*' };

test('the Audio filter keeps platform, recorded or browser-voice entries', async ({ page }) => {
  // Only "Hello" has platform recordings in both languages; "Good morning" only in English.
  await page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) => route.fulfill({ headers: cors, json: { artifacts: [
    { key: 'hello-en', url: 'https://api.freeappstore.online/a/1?v=1' }, { key: 'hello-zh', url: 'https://api.freeappstore.online/a/2?v=1' },
    { key: 'good-morning-en', url: 'https://api.freeappstore.online/a/3?v=1' },
  ] } }));
  await page.addInitScript(() => localStorage.setItem('fas:sayback:myPhrases', JSON.stringify([
    { id: 'own_a', en: 'Good luck', zh: '祝你好运', pinyin: 'zhù nǐ hǎo yùn', topic: 'my-phrases', difficulty: '', type: 'phrase' },
  ])));
  await page.goto('/');
  const progress = page.getByTestId('topbar-progress');
  await expect(progress).toHaveText('1/1281');

  await applyFilters(page, { audio: 'Platform' });
  await expect(progress).toHaveText('1/1');
  await expect(page.locator('.card')).toContainText('Hello');
  await expect(page.getByRole('button', { name: 'Filters, 1 active' })).toBeVisible();

  // Recorded: platform or bundled in both languages, so every pack entry but not the own phrase.
  await applyFilters(page, { audio: 'Recorded' });
  await expect(progress).toHaveText('1/1280');

  // Browser voice only: the own phrase.
  await applyFilters(page, { audio: 'Browser voice' });
  await expect(progress).toHaveText('1/1');
  await expect(page.locator('.card')).toContainText('Good luck');

  // No conversation line is recorded yet, so none passes Recorded.
  await applyFilters(page, { type: 'conversation', audio: 'Recorded' });
  await expect(page.getByText('No conversations match these filters.')).toBeVisible();
});

test('Profile sets the Audio filter the practice screen starts with', async ({ page }) => {
  await page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) => route.fulfill({ headers: cors, json: { artifacts: [] } }));
  await page.goto('/profile');
  await page.getByLabel('Default audio').selectOption('recorded');
  await page.goto('/');
  await expect(page.getByTestId('topbar-progress')).toHaveText('1/1280');
  await expect(page.getByRole('button', { name: 'Filters, 1 active' })).toBeVisible();
});
