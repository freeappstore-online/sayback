import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// sayback#23: the card lists every recording of the phrase as chips; tapping one plays it once.
declare global { interface Window { __played: string[]; __spoken: string[] } }
type Human = { speaker: string; licence: string; sourceUrl: string };
const json = (file: string) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const human: Record<string, Human> = json('../src/audio/human.json');
const config: { sets: { language: string; label: string; communitySet: string }[] } = json('../src/audio/config.json');
const first: { id: string; en: string; zh: string } = json('../src/data/packs/en-zh-v1.json').entries[0];
// Sets the platform has created (their id is committed by the community-generation workflow).
const created = config.sets.filter((s) => s.communitySet);
const chipsOf = (lang: 'en' | 'zh') => [
  ...created.filter((s) => s.language === lang).map((s) => s.label),
  ...(human[`${first.id}-${lang}`] ? [`Human · ${human[`${first.id}-${lang}`].speaker}`] : []),
  'Bundled',
  'Browser voice',
];
const row = (page: Page, lang: 'en' | 'zh') => page.getByRole('group', { name: lang === 'en' ? 'English recordings' : 'Mandarin recordings' });
/** 0.1 s of silence as an 8 kHz mono 8-bit WAV: the shortest recording a browser plays without a codec. */
function silence(): Buffer {
  const n = 800, b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  return b;
}
const wav = silence();

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
  // Every created set has a recording of the first phrase, at a URL that names its set.
  await page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) => {
    const set = /sets\/([^/]+)\/manifest/.exec(route.request().url())![1];
    const source = created.find((s) => s.communitySet === set);
    const artifacts = source ? [{
      key: `${first.id}-${source.language}`,
      url: `/v1/apps/sayback/generation/artifacts/${set}-${source.language}?v=1`,
    }] : [];
    return route.fulfill({ json: { artifacts }, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.route('**/v1/apps/sayback/generation/artifacts/**', (route) => route.fulfill({ body: wav, contentType: 'audio/wav', headers: { 'access-control-allow-origin': '*' } }));
  await page.addInitScript(() => {
    window.__played = []; window.__spoken = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) { window.__played.push(new URL(this.src).pathname); return play.call(this); };
    // A plain object cannot be assigned as utterance.voice, so the fake offers no voice.
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [], cancel() {}, pause() {}, resume() {},
      speak(u: SpeechSynthesisUtterance) { if (!u.text) return; window.__spoken.push(`${u.lang}:${u.text}`); setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 100); },
    } });
  });
  await page.goto('/');
  await expect(page.locator('.card .english')).toHaveText(first.en);
  await page.getByRole('button', { name: 'Recordings and audio credits' }).click();
});

for (const lang of ['en', 'zh'] as const) {
  test(`${lang}: the chips list the platform sets, the human recording, the bundled file and the browser voice, in that order`, async ({ page }) => {
    await expect(row(page, lang).getByRole('button')).toHaveText(chipsOf(lang));
  });
}

test('tapping a chip plays that recording once, labels it and marks the chip', async ({ page }) => {
  const target = created.find((s) => s.language === 'zh');
  test.skip(!target, 'no Mandarin set has been created yet');
  const chip = row(page, 'zh').getByRole('button', { name: new RegExp(`: ${target!.label}$`) });
  await chip.click();
  await expect(page.locator('.source')).toHaveText(`Audio: ${target!.label} (platform)`);
  await expect.poll(() => page.evaluate(() => window.__played)).toEqual([`/v1/apps/sayback/generation/artifacts/${target!.communitySet}-zh`]);
  // It ends on its own, and no session started.
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.status')).toHaveText('Ready');
  expect(await page.evaluate(() => window.__played)).toHaveLength(1);
});

test('tapping the English or Chinese text plays that phrase in that language with the best recording', async ({ page }) => {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: `Play English: ${first.en}` }).click();
  await expect.poll(() => page.evaluate(() => window.__played.length)).toBe(1);
  await page.getByRole('button', { name: `Play Mandarin: ${first.zh}` }).click();
  await expect.poll(() => page.evaluate(() => window.__played.length)).toBe(2);
  expect((await page.evaluate(() => window.__played))[1]).toMatch(/zh/);
  await expect(page.locator('.status')).toHaveText('Ready');
});

test('a human chip plays the human file and its attribution is visible on the card', async ({ page }) => {
  const credit = human[`${first.id}-zh`];
  test.skip(!credit, 'the first phrase has no human recording');
  await row(page, 'zh').getByRole('button', { name: `Play Mandarin recording: Human · ${credit.speaker}` }).click();
  await expect(page.locator('.source')).toHaveText(`Audio: human recording by ${credit.speaker}`);
  await expect.poll(() => page.evaluate(() => window.__played)).toEqual([`/audio/human/${first.id}-zh.m4a`]);
  const credits = page.getByRole('list', { name: 'Recording credits' });
  await expect(credits).toContainText(`human recording by ${credit.speaker}`);
  await expect(credits.getByRole('link', { name: credit.licence })).toBeVisible();
  await expect(credits.getByRole('link', { name: 'Lingua Libre on Wikimedia Commons' }).first()).toHaveAttribute('href', /^https:\/\/commons\.wikimedia\.org\//);
});

test('the browser voice chip speaks the text in that language', async ({ page }) => {
  await row(page, 'en').getByRole('button', { name: 'Play English recording: Browser voice' }).click();
  await expect(page.locator('.source')).toHaveText('Audio: browser voice');
  await expect.poll(() => page.evaluate(() => window.__spoken)).toEqual([`en-US:${first.en}`]);
  await row(page, 'zh').getByRole('button', { name: 'Play Mandarin recording: Browser voice' }).click();
  await expect.poll(() => page.evaluate(() => window.__spoken)).toEqual([`en-US:${first.en}`, `zh-CN:${first.zh}`]);
  expect(await page.evaluate(() => window.__played)).toEqual([]);
});

test('the recording chips fit a phone without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(row(page, 'zh').getByRole('button').last()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.locator('.bottom-bar')).toBeVisible();
});
