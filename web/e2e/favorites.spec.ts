import { expect, test, type Page } from '@playwright/test';
import { applyFilters } from './filters';
import { seed } from './fakeSpeech';

const card = (page: Page) => page.locator('.card');
const english = (page: Page) => card(page).locator('.english .say');
const progress = (page: Page) => page.getByTestId('topbar-progress');

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
  await page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) => route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }));
});

test('a card can be starred with the keyboard, practised later, and removed after reload', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/');
  const add = card(page).getByRole('button', { name: 'Add to favorites', exact: true });
  await expect(add).toHaveAttribute('aria-pressed', 'false');
  const box = (await add.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  const before = await progress(page).textContent();
  await add.focus();
  await page.keyboard.press('Enter');
  await expect(card(page).getByRole('button', { name: 'Remove from favorites' })).toHaveAttribute('aria-pressed', 'true');
  await expect(english(page)).toHaveText('Hello');
  await expect(progress(page)).toHaveText(before!);
  await expect(page.locator('.status')).toHaveText('Ready');
  await page.reload();
  await expect(card(page).getByRole('button', { name: 'Remove from favorites' })).toHaveAttribute('aria-pressed', 'true');
  await applyFilters(page, { topic: 'Favorites' });
  await expect(progress(page)).toHaveText('1/1');
  await expect(english(page)).toHaveText('Hello');
  await expect(page.locator('.practice ol li button')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/favorites-mobile.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await card(page).getByRole('button', { name: 'Remove from favorites' }).click();
  await expect(card(page)).toContainText('No favorites match these filters.');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeDisabled();
  await page.reload();
  await expect(card(page)).toContainText('No favorites match these filters.');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('fas:sayback:favorites')!))).toEqual([]);
});

test('a favorite conversation line plays alone rather than adding its whole conversation', async ({ page }) => {
  await seed(page, { thinkingSec: 0, practiceSec: 0, delaySec: 0 });
  await page.addInitScript(() => {
    window.__spoken = [];
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [], cancel() {}, pause() {}, resume() {},
      speak(u: SpeechSynthesisUtterance) { if (!u.text) return; window.__spoken.push(`${u.lang}:${u.text}`); setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 100); },
    } });
  });
  await page.goto('/');
  await applyFilters(page, { type: 'conversation', conversation: 'At the doctor' });
  await page.locator('.practice ol li button').nth(1).click();
  await expect(english(page)).toHaveText('I have a headache and a slight fever');
  await card(page).getByRole('button', { name: 'Add to favorites' }).click();
  await applyFilters(page, { topic: 'Favorites' });
  await expect(progress(page)).toHaveText('1/1');
  await expect(page.locator('.practice ol li button')).toHaveCount(1);
  await expect(card(page).getByTestId('speaker')).toHaveAccessibleName('Speaker B');
  // All types or conversation type both select this single card in Favorites.
  await page.reload();
  await expect(progress(page)).toHaveText('1/1');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.locator('.status')).toHaveText('Queue complete');
  expect(await page.evaluate(() => window.__spoken)).toEqual([
    'en-US:I have a headache and a slight fever', 'zh-CN:我头疼，还有点发烧。',
  ]);
});

test('Favorites supports own phrases and words, filters types, and ignores deleted cards', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('fas:sayback:favorites')) localStorage.setItem('fas:sayback:favorites', JSON.stringify(['water', 'own_saved', 'doctor-2', 'retired-card']));
    if (!localStorage.getItem('fas:sayback:myPhrases')) localStorage.setItem('fas:sayback:myPhrases', JSON.stringify([
      { id: 'own_saved', en: 'My saved phrase', zh: '我的句子', pinyin: 'wǒ de jùzi', topic: 'my-phrases', difficulty: '', type: 'phrase' },
    ]));
  });
  await page.goto('/');
  await applyFilters(page, { topic: 'Favorites' });
  await expect(progress(page)).toHaveText('1/3');
  await expect(page.locator('.practice ol')).toContainText('My saved phrase');
  await applyFilters(page, { type: 'word' });
  await expect(progress(page)).toHaveText('1/1');
  await expect(english(page)).toHaveText('Water');
  await applyFilters(page, { type: 'All' });
  await expect(progress(page)).toHaveText('1/3');
  await page.evaluate(() => localStorage.setItem('fas:sayback:myPhrases', '[]'));
  await page.reload();
  await expect(progress(page)).toHaveText('1/2');
  await expect(page.locator('.practice ol')).not.toContainText('My saved phrase');
});

test('saving a card during ordinary playback does not reset playback or its position', async ({ page }) => {
  await seed(page, { thinkingSec: 5, practiceSec: 5, delaySec: 0 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  const before = await progress(page).textContent();
  await card(page).getByRole('button', { name: 'Add to favorites' }).click();
  await expect(progress(page)).toHaveText(before!);
  await expect(english(page)).toHaveText('Hello');
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(page.locator('.status')).not.toHaveText('Ready');
  await card(page).getByRole('button', { name: 'Remove from favorites' }).click();
  await expect(progress(page)).toHaveText(before!);
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
});
