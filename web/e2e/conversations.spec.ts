import { test, expect, type Page } from '@playwright/test';
import { fakeRecognizer, seed } from './fakeSpeech';
import { applyFilters, stopSession } from './filters';

// The platform has recorded nothing: manifests are empty. Lines have no bundled file, so they play the browser voice (sayback#22).
test.beforeEach(({ page }) =>
  page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) =>
    route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }),
  ),
);

declare global { interface Window { __spoken: string[] } }
const fast = { thinkingSec: 0, practiceSec: 0, delaySec: 0 };
const play = (page: Page) => page.getByRole('button', { name: 'Play', exact: true }).click();
const pickList = (page: Page) => page.locator('.conversation-pick select');
const speaker = (page: Page) => page.getByTestId('speaker');
const openConversations = async (page: Page) => {
  await page.goto('/');
  await page.getByRole('group', { name: 'Practice category' }).getByRole('button', { name: 'Conversations' }).click();
};

/** A speechSynthesis that records each utterance as `lang:text` and ends it shortly after. A plain object cannot be assigned as utterance.voice, so it offers none. */
async function fakeBrowserVoice(page: Page) {
  await page.addInitScript(() => {
    window.__spoken = [];
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [], cancel() {}, pause() {}, resume() {},
      speak(u: SpeechSynthesisUtterance) { window.__spoken.push(`${u.lang}:${u.text}`); setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 150); },
    } });
  });
}

// The service worker would answer past the routes, so it is blocked here.
test.describe(() => {
  test.use({ serviceWorkers: 'block' });

  test('Conversations lists dialogs; picking one queues its lines in order with the speaker shown', async ({ page }) => {
    await openConversations(page);
    const pick = pickList(page);
    await expect(pick.locator('option')).toHaveCount(12);
    await expect(pick.locator('option').first()).toHaveText('Meeting a neighbour (Greetings, beginner)');
    await expect(speaker(page)).toHaveText('Speaker A');
    await expect(page.locator('.card .english')).toHaveText('Hello, I am your new neighbour');
    await pick.selectOption({ label: 'At the doctor (Health, intermediate)' });
    await expect(page.locator('.card .english')).toHaveText('Where do you feel unwell?');
    await expect(page.getByTestId('topbar-progress')).toHaveText('1/8');
    // The queue names the speaker of each line, in order.
    const rows = page.locator('.practice ol li button');
    await expect(rows).toHaveCount(8);
    await expect(rows.nth(0)).toContainText('A: Where do you feel unwell?');
    await expect(rows.nth(1)).toContainText('B: I have a headache and a slight fever');
    // Phrases are untouched.
    await page.getByRole('button', { name: 'Phrases', exact: true }).click();
    await expect(pickList(page)).toHaveCount(0);
    await expect(page.locator('.card .english')).toHaveText('Hello');
    await expect(speaker(page)).toHaveCount(0);
  });

  test('the topic and difficulty filters narrow the dialogs, and the type filter is not offered', async ({ page }) => {
    await openConversations(page);
    await page.getByRole('button', { name: /^Filters/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    await expect(sheet.getByRole('group', { name: 'Type' })).toHaveCount(0);
    await sheet.getByRole('button', { name: 'Apply filters' }).click();
    await applyFilters(page, { difficulty: 'beginner' });
    await expect(pickList(page).locator('option')).toHaveCount(5);
    await applyFilters(page, { topic: 'Weather' });
    await expect(pickList(page).locator('option')).toHaveText(['Weather and hometowns (Weather, beginner)']);
    await applyFilters(page, { topic: 'Health' });
    await expect(page.getByText('No conversations match these filters.')).toBeVisible();
  });

  test('the lines play in order, A then B, with the browser voice and no request for a bundled file', async ({ page }) => {
    await fakeBrowserVoice(page);
    await seed(page, { ...fast, maxPhrases: 4 });
    const requested: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/audio/en-zh-v1/')) requested.push(r.url()); });
    await openConversations(page);
    await pickList(page).selectOption({ label: 'At the doctor (Health, intermediate)' });
    await play(page);
    await expect(page.locator('.source')).toHaveText('Audio: browser voice');
    await expect(speaker(page)).toHaveText('Speaker A');
    await expect(speaker(page)).toHaveText('Speaker B', { timeout: 15000 });
    await expect(page.locator('.status')).toHaveText('Session complete: maximum phrases reached', { timeout: 20000 });
    expect(await page.evaluate(() => window.__spoken)).toEqual([
      'en-US:Where do you feel unwell?', 'zh-CN:你哪里不舒服？',
      'en-US:I have a headache and a slight fever', 'zh-CN:我头疼，还有点发烧。',
      'en-US:When did it start?', 'zh-CN:从什么时候开始的？',
      'en-US:It started last night', 'zh-CN:从昨天晚上开始的。',
    ]);
    expect(requested).toEqual([]);
  });

  test('a dialog stops after its last line, even with shuffle on', async ({ page }) => {
    await fakeBrowserVoice(page);
    await seed(page, { ...fast, shuffle: true });
    await openConversations(page);
    await pickList(page).selectOption({ label: 'Ordering noodles (Restaurant, beginner)' });
    await play(page);
    await expect(page.locator('.status')).toHaveText('Queue complete', { timeout: 30000 });
    const spoken = await page.evaluate(() => window.__spoken);
    expect(spoken).toHaveLength(14);
    expect(spoken[0]).toBe('en-US:Hello, how many people?');
    expect(spoken[12]).toBe('en-US:All right, please wait a moment');
  });

  test('the pronunciation check works per line', async ({ page }) => {
    await fakeBrowserVoice(page);
    await fakeRecognizer(page);
    await seed(page, { ...fast, practiceSec: 1, checkPronunciation: true });
    await openConversations(page);
    await play(page);
    await expect(page.getByTestId('listening')).toContainText('Say the phrase aloud', { timeout: 15000 });
    await page.evaluate(() => window.__speech.say('你好我是新搬来的邻居'));
    await expect(page.getByTestId('check-result')).toHaveAttribute('data-level', 'match');
    await expect(page.getByTestId('check-result')).toContainText('你好，我是新搬来的邻居。');
    await expect(speaker(page)).toHaveText('Speaker B', { timeout: 15000 });
    await stopSession(page);
  });
});

test('Profile chooses what the practice screen starts with', async ({ page }) => {
  await page.goto('/profile');
  await page.getByLabel('Start with').selectOption('conversations');
  await page.goto('/');
  await expect(pickList(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Conversations', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: 'test-results/conversations-mobile.png' });
});
