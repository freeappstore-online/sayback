import { test, expect, type Page } from '@playwright/test';

test.beforeEach(({ page }) =>
  page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) =>
    route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }),
  ),
);

type Spoken = { starts: { lang: string; whilePlaying: boolean }[]; micRequests: number; say: (text: string) => void };
declare global { interface Window { __speech: Spoken } }

/** A fake SpeechRecognition (the app is given it as the browser's own) and a fake microphone prompt. */
async function fakeRecognizer(page: Page, { mic = true }: { mic?: boolean } = {}) {
  await page.addInitScript((micAllowed) => {
    const playing = () => [...media].some((m) => !m.paused && !m.ended);
    const media = new Set<HTMLMediaElement>();
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) { media.add(this); return play.call(this); };
    let current: any;
    const speech: Spoken = {
      starts: [], micRequests: 0,
      say: (text) => { current?.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text, confidence: 0.9 }], { isFinal: true })] }); },
    };
    window.__speech = speech;
    class Fake {
      lang = ''; continuous = false; interimResults = false; maxAlternatives = 1;
      onstart: any; onend: any; onresult: any; onerror: any;
      start() { current = this; speech.starts.push({ lang: this.lang, whilePlaying: playing() }); this.onstart?.(); }
      stop() { if (current === this) current = undefined; this.onend?.(); }
      abort() { if (current === this) current = undefined; }
    }
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: Fake, configurable: true });
    Object.defineProperty(window, 'SpeechRecognition', { value: Fake, configurable: true });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: async () => { speech.micRequests++; if (!micAllowed) throw new DOMException('denied', 'NotAllowedError'); return { getTracks: () => [] }; } },
    });
  }, mic);
}

async function seed(page: Page, settings: Record<string, unknown>) {
  await page.addInitScript((value) => {
    if (!localStorage.getItem('fas:sayback:settings')) localStorage.setItem('fas:sayback:settings', JSON.stringify(value));
  }, settings);
}
const handsFree = { thinkingSec: 0, practiceSec: 0, delaySec: 0, handsFree: true, commandLangs: 'both', commandTimeoutSec: 0, onNoCommand: 'continue' };
const play = (page: Page) => page.getByRole('button', { name: 'Play', exact: true }).click();
const english = (page: Page) => page.locator('.card .english');
const listening = (page: Page) => page.getByTestId('listening');
const say = (page: Page, text: string) => page.evaluate((t) => window.__speech.say(t), text);

test('hands-free is off by default and asks for the microphone only when turned on', async ({ page }) => {
  await fakeRecognizer(page);
  await page.goto('/profile');
  const toggle = page.getByLabel('Wait for a spoken command instead of moving on');
  await expect(toggle).not.toBeChecked();
  await expect(page.getByTestId('handsfree-privacy')).toContainText('Sayback itself stores no audio');
  expect(await page.evaluate(() => window.__speech.micRequests)).toBe(0);
  await toggle.check();
  await expect(toggle).toBeChecked();
  expect(await page.evaluate(() => window.__speech.micRequests)).toBe(1);
  await page.getByLabel('Command languages').selectOption('zh');
  await page.getByLabel('Wait for a command').fill('7');
  await page.getByLabel('When no command is heard').selectOption('stop');
  await page.reload();
  await expect(toggle).toBeChecked();
  await expect(page.getByLabel('Command languages')).toHaveValue('zh');
  await expect(page.getByLabel('Wait for a command')).toHaveValue('7');
  await expect(page.getByLabel('When no command is heard')).toHaveValue('stop');
});

test('a refused microphone leaves hands-free off', async ({ page }) => {
  await fakeRecognizer(page, { mic: false });
  await page.goto('/profile');
  const toggle = page.getByLabel('Wait for a spoken command instead of moving on');
  await toggle.click();
  await expect(page.getByText('Microphone access was refused')).toBeVisible();
  await expect(toggle).not.toBeChecked();
});

test('without speech recognition the option is hidden and Profile explains why', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined, configurable: true });
    Object.defineProperty(window, 'SpeechRecognition', { value: undefined, configurable: true });
  });
  await page.goto('/profile');
  await expect(page.getByTestId('handsfree-unsupported')).toBeVisible();
  await expect(page.getByLabel('Wait for a spoken command instead of moving on')).toHaveCount(0);
});

test('with the mode off Sayback keeps moving on by itself and never listens', async ({ page }) => {
  await fakeRecognizer(page);
  await seed(page, { thinkingSec: 0, practiceSec: 0, delaySec: 0 });
  await page.goto('/');
  await play(page);
  await expect(english(page)).toHaveText('Good morning', { timeout: 15000 });
  expect(await page.evaluate(() => window.__speech.starts.length)).toBe(0);
  await expect(listening(page)).toHaveCount(0);
});

test('next, repeat, back and stop (English and Mandarin) steer the session; it never listens while audio plays', async ({ page }) => {
  await fakeRecognizer(page);
  await seed(page, handsFree);
  await page.goto('/');
  await play(page);
  await expect(listening(page)).toBeVisible({ timeout: 15000 });
  const first = (await english(page).textContent())!;
  await say(page, 'hmm what');
  await expect(english(page)).toHaveText(first);

  await say(page, 'Next');
  await expect(listening(page)).toBeVisible({ timeout: 15000 });
  const second = (await english(page).textContent())!;
  expect(second).not.toBe(first);

  await say(page, 'again');
  await expect(listening(page)).toBeVisible({ timeout: 15000 });
  await expect(english(page)).toHaveText(second);

  await say(page, 'back');
  await expect(listening(page)).toBeVisible({ timeout: 15000 });
  await expect(english(page)).toHaveText(first);

  await say(page, '下一个');
  await expect(listening(page)).toBeVisible({ timeout: 15000 });
  await expect(english(page)).toHaveText(second);

  await say(page, 'stop');
  await expect(listening(page)).toHaveCount(0);
  await expect(page.locator('.status')).toHaveText('Stopped');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();

  const starts = await page.evaluate(() => window.__speech.starts);
  expect(starts.length).toBeGreaterThan(4);
  expect(starts.every((s) => !s.whilePlaying)).toBe(true);
  expect(starts.some((s) => s.lang === 'en-US')).toBe(true);
});

test('Pause stops listening and Resume starts again', async ({ page }) => {
  await fakeRecognizer(page);
  await seed(page, handsFree);
  await page.goto('/');
  await play(page);
  await expect(listening(page)).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(listening(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(listening(page)).toBeVisible();
});

test('no command within the timeout continues to the next phrase', async ({ page }) => {
  await fakeRecognizer(page);
  await seed(page, { ...handsFree, commandTimeoutSec: 1, onNoCommand: 'continue' });
  await page.goto('/');
  await play(page);
  await expect(listening(page)).toBeVisible({ timeout: 15000 });
  const first = (await english(page).textContent())!;
  await expect(english(page)).not.toHaveText(first, { timeout: 15000 });
});

test('no command within the timeout stops when that is the setting', async ({ page }) => {
  await fakeRecognizer(page);
  await seed(page, { ...handsFree, commandTimeoutSec: 1, onNoCommand: 'stop' });
  await page.goto('/');
  await play(page);
  await expect(listening(page)).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.status')).toHaveText('No command heard: stopped', { timeout: 15000 });
  await expect(listening(page)).toHaveCount(0);
});
