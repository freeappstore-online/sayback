import { test, expect } from '@playwright/test';
import { applyFilters } from './filters';
import pack from '../src/data/packs/en-zh-v1.json' with { type: 'json' };

const lineCount = pack.conversations.reduce((n, c) => n + c.lines.length, 0);
const packCount = pack.entries.length + lineCount;

// sayback#33: the Audio filter selects any number of sources. The service worker is blocked so the manifest routes apply.
test.use({ serviceWorkers: 'block' });
const cors = { 'access-control-allow-origin': '*' };
const heart = 'EN · Kokoro v1.0 · af_heart', yunxi = 'ZH · Kokoro v1.0 · zm_yunxi';

test('the Audio filter keeps entries with a recording from the selected sources in both languages', async ({ page }) => {
  // Every set's manifest has "Hello" in both languages and "Good morning" in English only.
  await page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) => route.fulfill({ headers: cors, json: { artifacts: [
    { key: 'hello-en', url: 'https://api.freeappstore.online/a/1?v=1' }, { key: 'hello-zh', url: 'https://api.freeappstore.online/a/2?v=1' },
    { key: 'good-morning-en', url: 'https://api.freeappstore.online/a/3?v=1' },
  ] } }));
  await page.addInitScript(() => localStorage.setItem('fas:sayback:myPhrases', JSON.stringify([
    { id: 'own_a', en: 'Good luck', zh: '祝你好运', pinyin: 'zhù nǐ hǎo yùn', topic: 'my-phrases', difficulty: '', type: 'phrase' },
  ])));
  await page.goto('/');
  const progress = page.getByTestId('topbar-progress');
  await expect(progress).toHaveText(`1/${packCount + 1}`);

  // One model per language: only "Hello" has both.
  await applyFilters(page, { audio: [heart, yunxi] });
  await expect(progress).toHaveText('1/1');
  await expect(page.locator('.card')).toContainText('Hello');
  await expect(page.getByRole('button', { name: 'Filters, 1 active' })).toBeVisible();

  // Human only: the 312 pack entries with a human recording in both languages.
  await applyFilters(page, { audio: [heart, yunxi, 'Human'] });
  await expect(progress).toHaveText('1/312');

  // Adding the browser voice keeps everything: the own phrase and all conversation lines too.
  await applyFilters(page, { audio: ['Browser voice'] });
  await expect(progress).toHaveText(`1/${packCount + 1}`);

  // All clears the selection.
  await page.getByRole('button', { name: /^Filters/ }).click();
  const audio = page.getByRole('dialog', { name: 'Filters' }).getByRole('group', { name: 'Audio' });
  await audio.getByRole('button', { name: 'All', exact: true }).click();
  await expect(audio.getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(audio.getByRole('button', { name: 'Human', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Close filters' }).click();
  await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeVisible();

  // No conversation line has a bundled recording.
  await applyFilters(page, { type: 'conversation', audio: ['Bundled'] });
  await expect(page.getByText('No conversations match these filters.')).toBeVisible();
});

test('the audio sources are remembered when the app is opened again (sayback#39)', async ({ page }) => {
  await page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) => route.fulfill({ headers: cors, json: { artifacts: [] } }));
  await page.goto('/');
  await applyFilters(page, { audio: ['Human'] });
  await page.reload();
  await expect(page.getByTestId('topbar-progress')).toHaveText('1/312');
  await expect(page.getByRole('button', { name: 'Filters, 1 active' })).toBeVisible();
});

test('only entries with a recording play when the setting is on (sayback#45)', async ({ page }) => {
  await page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) => route.fulfill({ headers: cors, json: { artifacts: [] } }));
  await page.goto('/settings');
  const only = page.getByRole('checkbox', { name: /Only play entries with a recording/ });
  await only.check();
  await page.getByRole('link', { name: 'Practice' }).click();
  // Without platform recordings: the pack entries with a human or bundled recording in both languages, no conversation line.
  const progress = page.getByTestId('topbar-progress');
  await expect(progress).not.toHaveText(`1/${packCount + 1}`);
  await expect(progress).toHaveText(/^1\/\d+$/);
  await page.getByRole('button', { name: /^Filters/ }).click();
  const audio = page.getByRole('dialog', { name: 'Filters' }).getByRole('group', { name: 'Audio' });
  await expect(audio.getByRole('button', { name: 'Human', exact: true })).toBeVisible();
  await expect(audio.getByRole('button', { name: 'Browser voice', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close filters' }).click();
  await applyFilters(page, { type: 'conversation' });
  await expect(page.getByText('No conversations match these filters.')).toBeVisible();

  // Saved on the device; turning it off brings everything back.
  await page.reload();
  await expect(page.getByText('No conversations match these filters.')).toBeVisible();
  await page.goto('/settings');
  await page.getByRole('checkbox', { name: /Only play entries with a recording/ }).uncheck();
  await page.getByRole('link', { name: 'Practice' }).click();
  await expect(page.getByTestId('topbar-progress')).toHaveText(`1/${lineCount}`);
});
