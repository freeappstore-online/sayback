import { test, expect, type Page } from '@playwright/test';

test.beforeEach(({ page }) =>
  page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) =>
    route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }),
  ),
);

// Once the service worker controls the page (after a reload) its own manifest request bypasses the mock above.
test.use({ serviceWorkers: 'block' });

type Clip = { src: string; rate: number; pitch: boolean };
async function trackClips(page: Page) {
  await page.addInitScript(() => {
    const clips: { src: string; rate: number; pitch: boolean }[] = [];
    (window as unknown as { __clips: typeof clips }).__clips = clips;
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      clips.push({ src: this.src, rate: this.playbackRate, pitch: this.preservesPitch });
      return play.call(this);
    };
  });
}
const clips = (page: Page) => page.evaluate(() => (window as unknown as { __clips: Clip[] }).__clips);
const lang = (c: Clip) => c.src.match(/-(en|zh)\.m4a/)?.[1] ?? c.src;
const seed = (page: Page, extra: Record<string, unknown> = {}) =>
  page.addInitScript((e) => {
    if (!localStorage.getItem('fas:sayback:settings')) localStorage.setItem('fas:sayback:settings', JSON.stringify({ thinkingSec: 0, practiceSec: 1, delaySec: 0, maxPhrases: 1, ...e }));
  }, extra);
const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();

test('Settings lists every preset with a preview', async ({ page }) => {
  await page.goto('/settings');
  const group = page.getByRole('group', { name: 'Playback pattern' });
  await expect(group.getByRole('radio')).toHaveCount(10);
  await expect(group.getByRole('radio', { name: /Listen & repeat/ })).toBeChecked();
  await expect(page.getByTestId('preview-slow-natural')).toHaveText('EN · 中 0.75× · 中');
  await expect(page.getByTestId('preview-sandwich')).toHaveText('EN · 中 · EN · 中');
  await expect(page.getByTestId('preview-pair-slower')).toHaveText('EN · 中 · EN 0.75× · 中 0.75×');
});

test('Sandwich plays source, target, source, target at the step speed times each side\'s speed', async ({ page }) => {
  await trackClips(page);
  await seed(page, { sourceRate: 1.25, targetRate: 0.75 });
  await page.goto('/settings');
  await page.getByRole('radio', { name: /Sandwich/ }).check();
  await tab(page, 'Practice');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => (await clips(page)).length, { timeout: 30000 }).toBe(4);
  const played = await clips(page);
  expect(played.map(lang)).toEqual(['en', 'zh', 'en', 'zh']);
  expect(played.map((c) => c.rate)).toEqual([1.25, 0.75, 1.25, 0.75]);
  expect(played.every((c) => c.pitch)).toBe(true);
  await expect(page.locator('.status')).toHaveText('Session complete: maximum phrases reached', { timeout: 20000 });
});

test('Slow, then natural plays the target at 0.75 and then at 1', async ({ page }) => {
  await trackClips(page);
  await seed(page);
  await page.goto('/settings');
  await page.getByRole('radio', { name: /Slow, then natural/ }).check();
  await tab(page, 'Practice');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => (await clips(page)).length, { timeout: 30000 }).toBe(3);
  expect((await clips(page)).map((c) => `${lang(c)}@${c.rate}`)).toEqual(['en@1', 'zh@0.75', 'zh@1']);
});

test('a custom pattern is built with the keyboard-friendly editor, persists and plays', async ({ page }) => {
  await trackClips(page);
  await seed(page);
  await page.goto('/settings');
  await page.getByRole('radio', { name: /Custom/ }).check();
  const steps = page.getByRole('list', { name: 'Custom pattern steps' });
  await expect(steps.getByRole('listitem')).toHaveCount(3); // two steps and the Add button
  await page.getByRole('button', { name: 'Add step' }).click();
  await page.getByLabel('Step 3 side').selectOption('source');
  await page.getByLabel('Step 3 speed').selectOption('0.75');
  await page.getByLabel('Step 3 pause after').selectOption('practice');
  await page.getByRole('button', { name: 'Move step 3 up' }).click();
  await page.getByRole('button', { name: 'Move step 1 down' }).click();
  // Steps are now: source 0.75 (practice), source (think), target (practice).
  await expect(page.getByTestId('preview-custom')).toHaveText('EN 0.75× · EN · 中');

  await page.reload();
  await expect(page.getByRole('radio', { name: /Custom/ })).toBeChecked();
  await expect(page.getByTestId('preview-custom')).toHaveText('EN 0.75× · EN · 中');
  await expect(page.getByLabel('Step 1 speed')).toHaveValue('0.75');
  await expect(page.getByLabel('Step 3 pause after')).toHaveValue('practice');
  await page.getByRole('button', { name: 'Remove step 3' }).click();
  await expect(page.getByLabel('Step 3 side')).toHaveCount(0);

  await tab(page, 'Practice');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => (await clips(page)).length, { timeout: 30000 }).toBe(2);
  expect((await clips(page)).map((c) => `${lang(c)}@${c.rate}`)).toEqual(['en@0.75', 'en@1']);
});

test('hide target reveals the text at the first target step', async ({ page }) => {
  await trackClips(page);
  await seed(page, { hideTarget: true, thinkingSec: 3, patternId: 'reverse-quiz' });
  await page.goto('/');
  const card = page.locator('.card');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  // Reverse quiz starts with the target, so it is shown from the first step.
  await expect(card).toContainText('你好');
});

test('tapping a queue item shows its card and plays it once', async ({ page }) => {
  await trackClips(page);
  await seed(page, { thinkingSec: 0, practiceSec: 0, delaySec: 5 });
  await page.goto('/');
  const item = page.locator('ol li button').nth(1);
  const en = await item.locator('span').first().textContent();
  await item.click();
  await expect(page.locator('.card .english')).toHaveText(en!);
  await expect.poll(async () => (await clips(page)).map(lang), { timeout: 15000 }).toEqual(['en', 'zh']);
  await expect(page.locator('.status')).toHaveText('Ready', { timeout: 10000 });
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});
