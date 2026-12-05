import { test, expect, type Page } from '@playwright/test';
import { fakeRecognizer, seed } from './fakeSpeech';
import { applyFilters, stopSession } from './filters';
import pack from '../src/data/packs/en-zh-v1.json' with { type: 'json' };

const lineCount = pack.conversations.reduce((n, c) => n + c.lines.length, 0);
const packCount = pack.entries.length + lineCount;

// Session fixes from review (sayback#32).
test.use({ serviceWorkers: 'block' });
const cors = { 'access-control-allow-origin': '*' };
test.beforeEach(({ page }) =>
  page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) => route.fulfill({ json: { artifacts: [] }, headers: cors })),
);
const bar = (page: Page) => page.locator('.bottom-bar');
const progress = (page: Page) => page.getByTestId('topbar-progress');

test('leaving Practice during the pronunciation check turns the microphone off and ends the session', async ({ page }) => {
  await fakeRecognizer(page);
  await seed(page, { thinkingSec: 0, practiceSec: 3, delaySec: 0, checkPronunciation: true, handsFree: true, commandTimeoutSec: 1 });
  await page.goto('/');
  await bar(page).getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByTestId('listening')).toContainText('Say the phrase aloud', { timeout: 15000 });
  await page.locator('header').getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  expect(await page.evaluate(() => window.__speech.listening())).toBe(false);
  const starts = await page.evaluate(() => window.__speech.starts.length);
  // Past the check's grace time and the command timeout: nothing starts listening again, and the place is kept.
  await page.waitForTimeout(4500);
  expect(await page.evaluate(() => window.__speech.starts.length)).toBe(starts);
  expect(await page.evaluate(() => window.__speech.listening())).toBe(false);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Practice' }).click();
  await expect(progress(page)).toHaveText(/^1\//);
});

test('Previous goes back before the phrase the session started on', async ({ page }) => {
  await seed(page, { thinkingSec: 5, practiceSec: 5, delaySec: 0 });
  await page.goto('/');
  for (let i = 0; i < 2; i++) await bar(page).getByRole('button', { name: 'Next', exact: true }).click();
  await expect(progress(page)).toHaveText(/^3\//);
  await bar(page).getByRole('button', { name: 'Play', exact: true }).click();
  await bar(page).getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(progress(page)).toHaveText(/^2\//);
  await bar(page).getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(progress(page)).toHaveText(/^1\//);
  await expect(page.locator('ol li button[aria-current="true"]')).toContainText('Hello');
});

test('the session timer ends a session that waits for a spoken command without a timeout', async ({ page }) => {
  test.setTimeout(60000);
  await fakeRecognizer(page);
  // Twelve seconds of session, enough to reach the command wait under a loaded test run; the wait has no timeout.
  await seed(page, { thinkingSec: 0, practiceSec: 0, delaySec: 0, handsFree: true, commandTimeoutSec: 0, sessionMinutes: 0.2 });
  await page.goto('/');
  await bar(page).getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.locator('.status')).toHaveText('Listening', { timeout: 15000 });
  await expect(page.locator('.status')).toHaveText('Session complete: time is up', { timeout: 20000 });
  expect(await page.evaluate(() => window.__speech.listening())).toBe(false);
});

test('with an Audio filter, the place is kept across a visit to Settings even while the manifests load', async ({ page }) => {
  // The first five pack entries have platform recordings in both languages; the manifests take a moment to arrive.
  const ids = ['hello', 'good-morning', 'good-evening', 'goodbye', 'thank-you'];
  const artifacts = ids.flatMap((id) => ['en', 'zh'].map((l) => ({ key: `${id}-${l}`, url: `https://api.freeappstore.online/a/${id}-${l}?v=1` })));
  await page.route('**/v1/apps/sayback/generation/sets/*/manifest', async (route) => {
    await new Promise((r) => setTimeout(r, 800));
    await route.fulfill({ json: { artifacts }, headers: cors });
  });
  await page.goto('/');
  await applyFilters(page, { audio: ['EN · Kokoro v1.0 · af_heart', 'ZH · Kokoro v1.0 · zm_yunxi'] });
  await expect(progress(page)).toHaveText('1/5');
  for (let i = 0; i < 3; i++) await bar(page).getByRole('button', { name: 'Next', exact: true }).click();
  await expect(progress(page)).toHaveText('4/5');
  await page.locator('header').getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Practice' }).click();
  await expect(progress(page)).toHaveText('4/5');
  await page.waitForTimeout(1200);
  await expect(progress(page)).toHaveText('4/5');
});

// sayback#41 review fixes.
test('with Shuffle on, Play after tapping an item plays that item', async ({ page }) => {
  await seed(page, { shuffle: true, thinkingSec: 0, practiceSec: 0, delaySec: 0 });
  await page.goto('/');
  await page.locator('.practice ol li button').nth(4).click();
  const chosenProgress = await progress(page).textContent();
  const english = await page.locator('.card .english').textContent();
  await bar(page).getByRole('button', { name: 'Play', exact: true }).click();
  await expect(progress(page)).toHaveText(chosenProgress!);
  await expect(page.locator('.card .english')).toHaveText(english!);
  await bar(page).getByRole('button', { name: 'Stop', exact: true }).click();
});

test('the place is the same item after the queue changed (an own phrase added before it)', async ({ page }) => {
  // The first line of "Meeting a neighbour", saved as the app does: index and id. All types and topics: the 1,280 entries, then the lines.
  await page.addInitScript(() => { if (!localStorage.getItem('fas:sayback:position')) localStorage.setItem('fas:sayback:position', JSON.stringify({ index: 1280, id: 'neighbour-1' })); });
  await page.goto('/');
  await expect(progress(page)).toHaveText(`1281/${packCount}`);
  await expect(page.locator('.card .english .say')).toHaveText('Hello, I am your new neighbour');
  // An own phrase comes before the conversation lines, so index 1280 is now that phrase; the saved id finds the line.
  await page.evaluate(() => localStorage.setItem('fas:sayback:myPhrases', JSON.stringify([{ id: 'own_a', en: 'Good luck', zh: '祝你好运', pinyin: 'zhù nǐ hǎo yùn', topic: 'my-phrases', difficulty: '', type: 'phrase' }])));
  await page.reload();
  await expect(progress(page)).toHaveText(`1282/${packCount + 1}`);
  await expect(page.locator('.card .english .say')).toHaveText('Hello, I am your new neighbour');
});

test('Stop ends a tapped item playing outside a session', async ({ page }) => {
  await page.goto('/');
  const stop = bar(page).getByRole('button', { name: 'Stop', exact: true });
  await expect(stop).toBeDisabled();
  await page.locator('.practice ol li button').nth(1).click();
  await expect(stop).toBeEnabled();
  await stop.click();
  await expect(page.locator('.status')).toHaveText('Ready');
  await expect(stop).toBeDisabled();
});

test('with only recordings, an item whose recording fails is skipped instead of ending the session (sayback#45)', async ({ page }) => {
  await seed(page, { recordedOnly: true, thinkingSec: 5, practiceSec: 5, delaySec: 0 });
  await page.route('**/audio/**/hello-*.m4a', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('ol li button[aria-current="true"]')).toContainText('Hello');
  await bar(page).getByRole('button', { name: 'Play', exact: true }).click();
  await expect(progress(page)).toHaveText(/^2\//);
  await expect(bar(page).getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(page.locator('.status')).not.toContainText('Recording unavailable');
});

test('Shuffle replaces the saved phrase on refresh and Play starts with the phrase shown', async ({ page }) => {
  await seed(page, { shuffle: true, thinkingSec: 5, practiceSec: 0, delaySec: 0 });
  await page.addInitScript(() => {
    Math.random = () => 0;
    if (!localStorage.getItem('fas:sayback:position')) localStorage.setItem('fas:sayback:position', JSON.stringify({
      topic: 'travel', difficulty: 'intermediate', type: ['phrase'], audio: [], conversation: '', index: 0, id: 'i-am-lost',
    }));
  });
  await page.goto('/');
  const english = page.locator('.card .english .say');
  await expect(english).not.toHaveText('I am lost');
  const first = await english.textContent();
  // Refresh before anything has played: an unplayed saved item must not be pinned either.
  await page.reload();
  await expect(english).not.toHaveText(first!);
  const next = await english.textContent();
  await bar(page).getByRole('button', { name: 'Play', exact: true }).click();
  await expect(english).toHaveText(next!);
  await expect(page.locator('.status')).not.toHaveText('Ready');
  // Visiting Settings keeps the selected item; only a fresh page load reshuffles it.
  await page.locator('header').getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Practice' }).click();
  await expect(english).toHaveText(next!);
  await page.reload();
  await expect(english).not.toHaveText(next!);
});

test('Shuffle keeps prepared and manually selected starts across a visit to Settings', async ({ page }) => {
  await seed(page, { shuffle: true, thinkingSec: 5, practiceSec: 0, delaySec: 0 });
  await page.addInitScript(() => { Math.random = () => 0; });
  await page.goto('/');
  const english = page.locator('.card .english .say');
  await expect(english).toHaveText('Good morning');
  const prepared = await english.textContent();
  const visitSettings = async () => {
    await page.locator('header').getByRole('link', { name: 'Settings', exact: true }).click();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Practice' }).click();
  };
  await visitSettings();
  await expect(english).toHaveText(prepared!);
  await bar(page).getByRole('button', { name: 'Play', exact: true }).click();
  await expect(english).toHaveText(prepared!);
  await stopSession(page);
  await page.locator('.practice ol li button').nth(2).click();
  const selected = await english.textContent();
  await visitSettings();
  await bar(page).getByRole('button', { name: 'Play', exact: true }).click();
  await expect(english).toHaveText(selected!);
});

test('Shuffle waits for saved audio filters before preparing a fresh start', async ({ page }) => {
  await seed(page, { shuffle: true });
  await page.addInitScript(() => {
    Math.random = () => 0;
    if (!localStorage.getItem('fas:sayback:position')) localStorage.setItem('fas:sayback:position', JSON.stringify({
      topic: 'all', difficulty: 'all', type: ['phrase'], audio: ['en-kokoro-heart', 'zh-kokoro-yunxi'], conversation: '', index: 0, id: 'hello',
    }));
  });
  let release!: () => void;
  const manifestsReady = new Promise<void>((resolve) => { release = resolve; });
  const artifacts = ['hello', 'good-morning'].flatMap((id) => ['en', 'zh'].map((lang) => ({ key: `${id}-${lang}`, url: `https://api.freeappstore.online/a/${id}-${lang}?v=1` })));
  await page.route('**/v1/apps/sayback/generation/sets/*/manifest', async (route) => {
    await manifestsReady;
    await route.fulfill({ json: { artifacts }, headers: cors });
  });
  await page.goto('/');
  await expect(bar(page).getByRole('button', { name: 'Play', exact: true })).toBeDisabled();
  release();
  await expect(page.locator('.card .english .say')).toHaveText('Good morning');
  await expect(progress(page)).toHaveText('2/2');
});
