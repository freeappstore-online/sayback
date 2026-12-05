import { test, expect, type Page } from '@playwright/test';
import { fakeRecognizer, seed } from './fakeSpeech';
import { applyFilters, stopSession } from './filters';
import pack from '../src/data/packs/en-zh-v1.json' with { type: 'json' };

// The platform has recorded nothing: manifests are empty. Lines have no bundled file, so they play the browser voice (sayback#22).
test.beforeEach(({ page }) =>
  page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) =>
    route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }),
  ),
);

declare global { interface Window { __spoken: string[] } }
const fast = { thinkingSec: 0, practiceSec: 0, delaySec: 0 };
const play = (page: Page) => page.getByRole('button', { name: 'Play', exact: true }).click();
const speaker = (page: Page) => page.locator('.card').getByTestId('speaker');
/** Conversation is a value of the Type filter (sayback#28); the sheet then also picks which conversation. */
const openConversations = async (page: Page, conversation?: string) => {
  await page.goto('/');
  await applyFilters(page, { type: 'conversation', conversation });
};
/** The conversations the Filters sheet offers, after picking the given topic and difficulty. */
async function offered(page: Page, f: { topic?: string; difficulty?: string } = {}) {
  await page.getByRole('button', { name: /^Filters/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Filters' });
  if (f.topic) await sheet.getByRole('group', { name: 'Topic' }).getByRole('button', { name: f.topic, exact: true }).click();
  if (f.difficulty) await sheet.getByRole('group', { name: 'Difficulty' }).getByRole('button', { name: f.difficulty, exact: true }).click();
  const titles = await sheet.getByRole('group', { name: 'Conversation' }).getByRole('button').allTextContents();
  await sheet.getByRole('button', { name: 'Close filters' }).click();
  return titles;
}

/** A speechSynthesis that records each utterance as `lang:text` and ends it shortly after. A plain object cannot be assigned as utterance.voice, so it offers none. */
async function fakeBrowserVoice(page: Page) {
  await page.addInitScript(() => {
    window.__spoken = [];
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [], cancel() {}, pause() {}, resume() {},
      speak(u: SpeechSynthesisUtterance) { if (!u.text) return; window.__spoken.push(`${u.lang}:${u.text}`); setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 150); },
    } });
  });
}

// The service worker would answer past the routes, so it is blocked here.
test.describe(() => {
  test.use({ serviceWorkers: 'block' });

  test('the conversation type lists dialogs in Filters; picking one queues its lines in order with the speaker shown', async ({ page }) => {
    await openConversations(page);
    // No category buttons or picker on the practice screen: it is all in Filters.
    await expect(page.locator('.practice select, .practice .chip:not(.recordings .chip)')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Filters, 1 active' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Meeting a neighbour' })).toBeVisible();
    await expect(speaker(page)).toHaveAccessibleName('Speaker A');
    await expect(page.locator('.card .english .say')).toHaveText('Hello, I am your new neighbour');
    // All, then every conversation; All queues every one, each under its title.
    const titles = await offered(page);
    expect(titles).toHaveLength(pack.conversations.length + 1);
    expect(titles.slice(0, 2)).toEqual(['All', 'Meeting a neighbour']);
    await applyFilters(page, { conversation: 'At the doctor' });
    await expect(page.getByRole('heading', { name: 'At the doctor' })).toBeVisible();
    await expect(page.locator('.card .english .say')).toHaveText('Where do you feel unwell?');
    await expect(page.getByTestId('topbar-progress')).toHaveText('1/8');
    // The queue names the speaker of each line, in order.
    const rows = page.locator('.practice ol li button');
    await expect(rows).toHaveCount(8);
    await expect(rows.nth(0)).toHaveAccessibleName(/^Speaker A Where do you feel unwell\?/);
    await expect(rows.nth(1)).toHaveAccessibleName(/^Speaker B I have a headache and a slight fever/);
    // A newly appended story can be selected, and its place survives a reload.
    await applyFilters(page, { conversation: 'The cat is in charge' });
    await expect(page.getByRole('heading', { name: 'The cat is in charge' })).toBeVisible();
    await expect(page.locator('.card .english .say')).toHaveText('Where is your cat?');
    await expect(page.getByTestId('topbar-progress')).toHaveText('1/12');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'The cat is in charge' })).toBeVisible();
    await expect(page.locator('.card .english .say')).toHaveText('Where is your cat?');
    // Back to phrases through the same Type filter.
    await applyFilters(page, { type: 'All' });
    await expect(page.getByRole('heading', { name: 'Queue' })).toBeVisible();
    await expect(page.locator('.card .english')).toHaveText('Hello');
    await expect(speaker(page)).toHaveCount(0);
  });

  test('the topic and difficulty filters narrow the conversations offered', async ({ page }) => {
    await openConversations(page, 'At the doctor');
    expect(await offered(page, { difficulty: 'beginner' })).toHaveLength(pack.conversations.filter((c) => c.difficulty === 'beginner').length + 1);
    // Changing difficulty immediately clears an incompatible selected conversation, including after closing.
    await expect(page.locator('.card .english .say')).toHaveText('Hello, I am your new neighbour');
    await page.getByRole('button', { name: /^Filters/ }).click();
    await expect(page.getByRole('dialog', { name: 'Filters' }).getByRole('group', { name: 'Conversation' }).getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    expect(await offered(page, { topic: 'Weather' })).toEqual(['All', 'Weather and hometowns', 'A rainy day']);
    await page.getByRole('button', { name: /^Filters/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    await sheet.getByRole('group', { name: 'Topic' }).getByRole('button', { name: 'Colours', exact: true }).click();
    await expect(sheet.getByText('No conversations match these filters.')).toBeVisible();
    await sheet.getByRole('button', { name: 'Close filters' }).click();
    await expect(page.getByText('No conversations match these filters.')).toBeVisible();
  });

  test('the lines play in order, A then B, with the browser voice and no request for a bundled file', async ({ page }) => {
    await fakeBrowserVoice(page);
    await seed(page, { ...fast, maxPhrases: 4 });
    const requested: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/audio/en-zh-v1/')) requested.push(r.url()); });
    await openConversations(page, 'At the doctor');
    await play(page);
    await page.getByRole('button', { name: 'Recordings and audio credits' }).click();
    await expect(page.locator('.source')).toHaveText('Audio: browser voice');
    await expect(speaker(page)).toHaveAccessibleName('Speaker A');
    await expect(speaker(page)).toHaveAccessibleName('Speaker B', { timeout: 15000 });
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
    await openConversations(page, 'Ordering noodles');
    await play(page);
    await expect(page.locator('.status')).toHaveText('Conversation complete', { timeout: 30000 });
    const spoken = await page.evaluate(() => window.__spoken);
    expect(spoken).toHaveLength(14);
    expect(spoken[0]).toBe('en-US:Hello, how many people?');
    expect(spoken[12]).toBe('en-US:All right, please wait a moment');
  });

  // sayback#34: with every conversation queued, one plays through and the session stops, unless it continues to the next.
  test('one conversation plays and stops; Continue to the next conversation goes on', async ({ page }) => {
    await fakeBrowserVoice(page);
    await seed(page, { ...fast });
    await openConversations(page);
    await play(page);
    await expect(page.locator('.status')).toHaveText('Conversation complete', { timeout: 30000 });
    expect(await page.evaluate(() => window.__spoken)).toHaveLength(16);
  });

  test('Continue to the next conversation plays the next one in order', async ({ page }) => {
    await fakeBrowserVoice(page);
    await seed(page, { ...fast, continueConversations: true, maxPhrases: 9 });
    await openConversations(page);
    await play(page);
    await expect(page.locator('.status')).toHaveText('Session complete: maximum phrases reached', { timeout: 30000 });
    const spoken = await page.evaluate(() => window.__spoken);
    expect(spoken[16]).toBe('en-US:Hello, how many people?');
  });

  test('phrases and conversations can be selected together', async ({ page }) => {
    await page.goto('/');
    await applyFilters(page, { topic: 'Restaurant', type: ['phrase', 'conversation'] });
    await expect(page.getByRole('button', { name: 'Filters, 2 active' })).toBeVisible();
    // Restaurant phrases, then the lines of its conversations under their titles.
    const count = pack.entries.filter((e) => e.topic === 'restaurant' && e.type === 'phrase').length
      + pack.conversations.filter((c) => c.topic === 'restaurant').reduce((n, c) => n + c.lines.length, 0);
    await expect(page.getByTestId('topbar-progress')).toHaveText(`1/${count}`);
    await expect(page.getByRole('heading', { name: 'Ordering noodles' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Four or ten?' })).toBeVisible();
    await expect(speaker(page)).toHaveCount(0);
    // Choosing a line from the queue goes to that conversation.
    await page.getByRole('button', { name: /^Speaker A Hello, how many people\?/ }).click();
    await expect(speaker(page)).toHaveAccessibleName('Speaker A');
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
    await expect(speaker(page)).toHaveAccessibleName('Speaker B', { timeout: 15000 });
    await stopSession(page);
  });
});

test('the practice screen reopens on conversations when they were the last type chosen (sayback#39)', async ({ page }) => {
  await page.goto('/');
  await applyFilters(page, { type: 'conversation' });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Meeting a neighbour' })).toBeVisible();
  await expect(speaker(page)).toHaveAccessibleName('Speaker A');
  await page.screenshot({ path: 'test-results/conversations-mobile.png' });
});

// sayback#40: what is played is listed in History, newest first.
test('History lists what was played, newest first, and can be cleared', async ({ page }) => {
  await page.goto('/');
  await applyFilters(page, { type: 'conversation', conversation: 'Ordering noodles' });
  const rows = page.locator('.practice ol li button');
  await rows.nth(0).click();
  await rows.nth(1).click();
  // sayback#44: the conversation's title heads the card, and the queue lists only the current line and those after it.
  await expect(page.locator('.practice > h2 + .card')).toBeVisible();
  await expect(page.locator('.practice > h2')).toHaveText('Ordering noodles');
  await expect(rows.nth(0)).toHaveAttribute('aria-current', 'true');
  await expect(rows.nth(0)).toHaveAccessibleName(/^Speaker B Two\. Do you have a menu\?/);
  await expect(rows).toHaveCount(6);
  await expect(page.locator('.practice ol').getByRole('button', { name: /^Speaker A Hello, how many people\?/ })).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'History' }).click();
  const played = page.getByTestId('played').locator('li');
  await expect(played).toHaveCount(2);
  await expect(played.nth(0).getByTestId('speaker')).toHaveAccessibleName('Speaker B');
  await expect(played.nth(0)).toContainText('Two. Do you have a menu?');
  await expect(played.nth(1).getByTestId('speaker')).toHaveAccessibleName('Speaker A');
  await expect(played.nth(1)).toContainText('Hello, how many people?');
  await page.getByRole('button', { name: 'Clear history' }).click();
  await expect(page.getByText('Nothing played yet.')).toBeVisible();
});
