import { test, expect, type Page } from '@playwright/test';
import { applyFilters } from './filters';
import pack from '../src/data/packs/en-zh-v1.json' with { type: 'json' };

test.beforeEach(({ page }) =>
  page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) =>
    route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }),
  ),
);

const card = (page: Page) => page.locator('.card');
const play = (page: Page) => page.getByRole('button', { name: 'Play', exact: true }).click();

/** Move focus with Tab until the element called `name` has it, then press Enter on it. */
async function tabTo(page: Page, name: string) {
  for (let i = 0; i < 120; i++) {
    await page.keyboard.press('Tab');
    const label = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent?.trim() ?? '');
    if (label === name) return;
  }
  throw new Error(`Tab never reached "${name}"`);
}

/** Record every media element the app creates, so a test can see whether one is still playing. */
async function trackAudio(page: Page) {
  await page.addInitScript(() => {
    const elements: HTMLMediaElement[] = [];
    const sources: string[] = [];
    (window as unknown as { __audio: HTMLMediaElement[]; __played: string[] }).__audio = elements;
    (window as unknown as { __played: string[] }).__played = sources;
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (!elements.includes(this)) elements.push(this);
      sources.push(this.src);
      return play.call(this);
    };
  });
}

test('practice settings are saved on the device and still applied after a reload', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Practice' })).toBeVisible();
  await page.getByLabel('Language direction').selectOption('zh-en');
  await page.getByLabel('Thinking pause').fill('4');
  await page.getByLabel('Practice pause').fill('7');
  await page.getByLabel('Delay between phrases').fill('2');
  await page.getByLabel('Source speed').fill('1.25');
  await page.getByLabel('Target speed').fill('0.5');
  await page.getByLabel('Repeat each phrase').fill('3');
  await page.getByLabel('Session timer').fill('12');
  await page.getByLabel('Maximum phrases').fill('8');
  await page.getByLabel('Loop the queue').check();
  await page.getByLabel('Shuffle').check();
  await page.getByLabel('Show pinyin').uncheck();
  await page.getByLabel('Hide the target text').check();

  await page.reload();
  await expect(page.getByLabel('Language direction')).toHaveValue('zh-en');
  await expect(page.getByLabel('Thinking pause')).toHaveValue('4');
  await expect(page.getByLabel('Practice pause')).toHaveValue('7');
  await expect(page.getByLabel('Delay between phrases')).toHaveValue('2');
  await expect(page.getByLabel('Source speed')).toHaveValue('1.25');
  await expect(page.getByLabel('Target speed')).toHaveValue('0.5');
  await expect(page.getByLabel('Repeat each phrase')).toHaveValue('3');
  await expect(page.getByLabel('Session timer')).toHaveValue('12');
  await expect(page.getByLabel('Maximum phrases')).toHaveValue('8');
  await expect(page.getByLabel('Loop the queue')).toBeChecked();
  await expect(page.getByLabel('Shuffle')).toBeChecked();
  await expect(page.getByLabel('Show pinyin')).not.toBeChecked();
  await expect(page.getByLabel('Hide the target text')).toBeChecked();

  // The main screen keeps the filters and direction; Shuffle prepares a new item on reload.
  await page.goto('/');
  await applyFilters(page, { topic: 'Food and drink', difficulty: 'beginner', type: 'word' });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Filters, 3 active' })).toBeVisible();
  await page.getByRole('button', { name: /^Filters/ }).click();
  for (const [group, value] of [['Topic', 'Food and drink'], ['Difficulty', 'beginner'], ['Type', 'word']]) await expect(page.getByRole('group', { name: group }).getByRole('button', { name: value, exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  const selected = await card(page).locator('.chinese .say').textContent();
  expect(pack.entries.filter((e) => e.topic === 'food' && e.difficulty === 'beginner' && e.type === 'word').map((e) => e.zh)).toContain(selected);
  await expect(page.locator('ol li button span').first()).toHaveText(selected!);
  await expect(card(page).locator('.pinyin')).toHaveCount(0);
});

test('the Settings page is reachable by keyboard and Practice keeps its place', async ({ page }) => {
  await page.goto('/');
  await applyFilters(page, { topic: 'Food and drink' });
  await page.locator('ol li button').nth(1).click();
  const place = await page.getByTestId('topbar-progress').textContent();
  expect(place?.trim().startsWith('2/')).toBe(true);
  const english = await card(page).locator('.english').textContent();

  await page.locator('body').focus();
  await tabTo(page, 'Settings');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();

  await tabTo(page, 'Practice');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('button', { name: 'Filters, 1 active' })).toBeVisible();
  await expect(page.getByTestId('topbar-progress')).toHaveText(place!.trim());
  await expect(card(page).locator('.english')).toHaveText(english!);

  // Browser Back returns to the same place too.
  await page.locator('header').getByRole('link', { name: 'Settings', exact: true }).click();
  await page.goBack();
  await expect(card(page).locator('.english')).toHaveText(english!);
});

test('playback stops when Settings opens', async ({ page }) => {
  await trackAudio(page);
  await page.addInitScript(() => localStorage.setItem('fas:sayback:settings', JSON.stringify({ thinkingSec: 5, practiceSec: 5, delaySec: 5 })));
  await page.goto('/');
  await play(page);
  await expect(page.locator('.status')).toHaveText('Speaking source');
  await page.locator('header').getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  const states = await page.evaluate(() => (window as unknown as { __audio: HTMLMediaElement[] }).__audio.map((a) => a.paused));
  expect(states.length).toBeGreaterThan(0);
  expect(states.every(Boolean)).toBe(true);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Practice' }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('playback speed and hiding the target apply when playback starts', async ({ page }) => {
  await trackAudio(page);
  await page.addInitScript(() => localStorage.setItem('fas:sayback:settings', JSON.stringify({ thinkingSec: 5, practiceSec: 10, delaySec: 0, maxPhrases: 1, playbackRate: 0.5, hideTarget: true })));
  await page.goto('/');
  await expect(card(page)).toContainText('你好');
  await play(page);
  await expect(page.locator('.status')).toHaveText('Think', { timeout: 10000 });
  await expect(card(page)).toContainText('Hello');
  await expect(card(page)).not.toContainText('你好');
  const rate = await page.evaluate(() => (window as unknown as { __audio: HTMLMediaElement[] }).__audio[0].playbackRate);
  expect(rate).toBe(0.5);
  await expect(page.locator('.status')).toHaveText('Practice aloud', { timeout: 20000 });
  await expect(card(page)).toContainText('你好');
});

test('repeat plays each phrase that many times before moving on', async ({ page }) => {
  await trackAudio(page);
  await page.addInitScript(() => localStorage.setItem('fas:sayback:settings', JSON.stringify({ thinkingSec: 0, practiceSec: 0, delaySec: 0, repeatCount: 2 })));
  await page.goto('/');
  await play(page);
  await expect(card(page)).toContainText('Good morning', { timeout: 30000 });
  const played = await page.evaluate(() => (window as unknown as { __played: string[] }).__played.map((u) => u.split('/').pop()));
  expect(played.slice(0, 5)).toEqual(['hello-en.m4a', 'hello-zh.m4a', 'hello-en.m4a', 'hello-zh.m4a', 'good-morning-en.m4a']);
});

test('the practice screen has no settings and Settings has them all', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('input[type=range], input[type=number], input[type=checkbox]')).toHaveCount(0);
  await expect(page.getByLabel('Language direction')).toHaveCount(0);
  await expect(page.getByLabel('Loop the queue')).toHaveCount(0);
  await page.locator('header').getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.locator('.practice-settings input[type=range]')).toHaveCount(8);
  await expect(page.locator('.practice-settings input[type=number]')).toHaveCount(3);
  await expect(page.locator('.practice-settings input[type=checkbox]')).toHaveCount(8); // six (with Continue to the next conversation and Only play entries with a recording), plus the hands-free and pronunciation check toggles (shown where the browser has speech recognition)
  await expect(page.locator('.practice-settings select')).toHaveCount(4); // the direction plus a font for each card line
});

test('card text size and font apply to the original, translation and pinyin separately', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fas:sayback:settings', JSON.stringify({ originalSize: 40, translationSize: 18, pinyinSize: 30, translationFont: 'serif' })));
  await page.goto('/');
  await expect(page.locator('.card')).not.toContainText(/now playing/i);
  await expect(page.locator('.english')).toHaveCSS('font-size', '40px');
  await expect(page.locator('.chinese')).toHaveCSS('font-size', '18px');
  await expect(page.locator('.chinese')).toHaveCSS('font-family', /^ui-serif, serif$/);
  await expect(page.locator('.chinese')).toHaveAttribute('lang', 'zh-Hans');
  await expect(page.locator('.pinyin')).toHaveCSS('font-size', '30px');
  await page.goto('/settings');
  await expect(page.getByLabel(/Original size: 40px/)).toBeVisible();
});
