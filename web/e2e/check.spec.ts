import { test, expect, type Page } from '@playwright/test';
import { fakeRecognizer, seed } from './fakeSpeech';
import { stopSession } from './filters';

test.beforeEach(({ page }) =>
  page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) =>
    route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }),
  ),
);

const base = { thinkingSec: 0, practiceSec: 1, delaySec: 0, checkPronunciation: true };
const play = (page: Page) => page.getByRole('button', { name: 'Play', exact: true }).click();
const english = (page: Page) => page.locator('.card .english');
const listening = (page: Page) => page.getByTestId('listening');
const result = (page: Page) => page.getByTestId('check-result');
const say = (page: Page, text: string) => page.evaluate((t) => window.__speech.say(t), text);

test('the check is off by default, asks for the microphone once when turned on, and shares the privacy note', async ({ page }) => {
  await fakeRecognizer(page);
  await page.goto('/settings');
  const toggle = page.getByLabel('Listen to me say the phrase and compare it');
  await expect(toggle).not.toBeChecked();
  await expect(page.getByTestId('handsfree-privacy')).toHaveCount(1);
  await expect(page.getByLabel('Replay a missed phrase once before moving on')).toHaveCount(0);
  expect(await page.evaluate(() => window.__speech.micRequests)).toBe(0);
  await toggle.check();
  expect(await page.evaluate(() => window.__speech.micRequests)).toBe(1);
  // The microphone permission is shared: hands-free does not ask again.
  await page.getByLabel('Wait for a spoken command instead of moving on').check();
  expect(await page.evaluate(() => window.__speech.micRequests)).toBe(1);
  await page.getByLabel('Replay a missed phrase once before moving on').check();
  await page.getByLabel('Keep the results of my last sessions on this device').check();
  await page.reload();
  await expect(toggle).toBeChecked();
  await expect(page.getByLabel('Replay a missed phrase once before moving on')).toBeChecked();
  await expect(page.getByLabel('Keep the results of my last sessions on this device')).toBeChecked();
});

test('a refused microphone leaves the check off, and no recognition hides it', async ({ page }) => {
  await fakeRecognizer(page, { mic: false });
  await page.goto('/settings');
  await page.getByLabel('Listen to me say the phrase and compare it').click();
  await expect(page.getByText('Microphone access was refused, so the pronunciation check stays off')).toBeVisible();
  await expect(page.getByLabel('Listen to me say the phrase and compare it')).not.toBeChecked();
});

test('with the check off Sayback never listens', async ({ page }) => {
  await fakeRecognizer(page);
  await seed(page, { thinkingSec: 0, practiceSec: 0, delaySec: 0 });
  await page.goto('/');
  await play(page);
  await expect(english(page)).toHaveText('Good morning', { timeout: 15000 });
  expect(await page.evaluate(() => window.__speech.starts.length)).toBe(0);
  await expect(result(page)).toHaveCount(0);
});

test('Mandarin: a match, a close tone and a miss show a badge with the differing syllables, then a summary', async ({ page }) => {
  await fakeRecognizer(page);
  await seed(page, { ...base, keepHistory: true });
  await page.goto('/');
  await play(page);
  // Hello (你好): listening starts with the practice pause, never while audio plays.
  await expect(listening(page)).toContainText('Say the phrase aloud', { timeout: 15000 });
  await say(page, '你好。');
  await expect(result(page)).toHaveAttribute('data-level', 'match');
  await expect(result(page)).toContainText('Heard: 你好');
  await expect(english(page)).toHaveText('Good morning', { timeout: 15000 });
  // Good morning (早上好): wrong tone on 好.
  await expect(listening(page)).toBeVisible({ timeout: 15000 });
  await say(page, '早上豪');
  await expect(result(page)).toHaveAttribute('data-level', 'close');
  await expect(result(page)).toContainText('hǎo 好 (tone)');
  // Good evening (晚上好): nothing like it.
  await expect(english(page)).toHaveText('Good evening', { timeout: 15000 });
  await expect(listening(page)).toBeVisible({ timeout: 15000 });
  await say(page, '再见');
  await expect(result(page)).toHaveAttribute('data-level', 'missed');
  await expect(result(page)).toContainText('Differs');
  await page.getByRole('button', { name: 'Recordings and audio credits' }).click();
  await expect(page.getByRole('dialog', { name: 'Recordings' })).toContainText('guide only');
  await page.keyboard.press('Escape');
  await stopSession(page);
  const summary = page.getByTestId('check-summary');
  await expect(summary).toContainText('1 matched, 1 close, 1 missed');
  await expect(summary).toContainText('Practise again: Good evening');
  const starts = await page.evaluate(() => window.__speech.starts);
  expect(starts.length).toBeGreaterThanOrEqual(3);
  expect(starts.every((s) => s.lang === 'zh-CN' && !s.whilePlaying)).toBe(true);
  // The session is kept on this device.
  await page.goto('/settings');
  await expect(page.getByTestId('check-history')).toContainText('1 matched, 1 close, 1 missed. Practise again: Good evening');
  await page.getByRole('button', { name: 'Clear history' }).click();
  await expect(page.getByTestId('check-history')).toHaveCount(0);
});

test('English target: normalized word match, in en-US', async ({ page }) => {
  await fakeRecognizer(page);
  await seed(page, { ...base, reverse: true });
  await page.goto('/');
  await play(page);
  await expect(listening(page)).toBeVisible({ timeout: 15000 });
  await say(page, 'HELLO!');
  await expect(result(page)).toHaveAttribute('data-level', 'match');
  expect((await page.evaluate(() => window.__speech.starts))[0].lang).toBe('en-US');
});

test('nothing heard counts as missed once the grace period is over', async ({ page }) => {
  await fakeRecognizer(page);
  // Finish on this card so its result remains visible instead of becoming stale feedback on the next card.
  await seed(page, { ...base, maxPhrases: 1 });
  await page.goto('/');
  await play(page);
  await expect(result(page)).toContainText('Nothing heard', { timeout: 15000 });
  await expect(result(page)).toHaveAttribute('data-level', 'missed');
  await expect(page.getByTestId('check-summary')).toContainText('1 missed');
});

test('a missed phrase is replayed once, then the session moves on', async ({ page }) => {
  await fakeRecognizer(page);
  await seed(page, { ...base, replayMissed: true });
  await page.goto('/');
  await play(page);
  await expect(listening(page)).toBeVisible({ timeout: 15000 });
  await say(page, '再见');
  await expect(listening(page)).toHaveCount(0);
  await expect(listening(page)).toBeVisible({ timeout: 15000 });
  await expect(english(page)).toHaveText('Hello');
  await say(page, '再见');
  await expect(result(page)).toContainText('after a replay');
  await expect(english(page)).toHaveText('Good morning', { timeout: 15000 });
});

test('with hands-free on, the check comes first and the command is listened for afterwards', async ({ page }) => {
  await fakeRecognizer(page);
  await seed(page, { ...base, handsFree: true, commandLangs: 'en', commandTimeoutSec: 0 });
  await page.goto('/');
  await play(page);
  await expect(listening(page)).toContainText('Say the phrase aloud', { timeout: 15000 });
  await say(page, '你好');
  await expect(result(page)).toHaveAttribute('data-level', 'match');
  await expect(listening(page)).toContainText('Say: next', { timeout: 15000 });
  await expect(english(page)).toHaveText('Hello');
  await say(page, 'next');
  await expect(english(page)).toHaveText('Good morning', { timeout: 15000 });
  const starts = await page.evaluate(() => window.__speech.starts);
  expect(starts[0].lang).toBe('zh-CN');
  expect(starts.every((s) => !s.whilePlaying)).toBe(true);
});

test('390px: the practice screen with a badge', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeRecognizer(page);
  await seed(page, { ...base, practiceSec: 4 });
  await page.goto('/');
  await play(page);
  await expect(listening(page)).toBeVisible({ timeout: 15000 });
  await say(page, '你好');
  await expect(result(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= 390)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('practice-badge-390.png') });
});

test.describe('unavailable pronunciation check', () => {
  test.use({ serviceWorkers: 'block' });
  test('a missing comparison chunk skips the check and continues without an unhandled error', async ({ page }) => {
    await fakeRecognizer(page);
    await seed(page, { ...base, handsFree: true, commandLangs: 'en', commandTimeoutSec: 0 });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/assets/compare-*.js', (route) => route.abort());
    await page.goto('/');
    await play(page);
    await expect(listening(page)).toContainText('Say the phrase aloud', { timeout: 15000 });
    await say(page, '你好');
    await expect(page.getByText('Pronunciation check unavailable: check skipped', { exact: true })).toBeVisible();
    await expect(listening(page)).toContainText('Say: next', { timeout: 15000 });
    expect(errors).toEqual([]);
  });
});
