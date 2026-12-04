import { test, expect, type Page } from '@playwright/test';
import { applyFilters, stopSession } from './filters';

test.beforeEach(({ page }) =>
  page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) =>
    route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }),
  ),
);

/**
 * iOS/desktop Safari only let a media element play() outside a user gesture once that same
 * element has been played inside one. Headless Chromium and Playwright's WebKit do not enforce
 * this, so model the rule: an element that was never played within 150 ms of a click is refused.
 */
async function enforceGestureUnlock(page: Page) {
  await page.addInitScript(() => {
    let lastClick = -1e9;
    addEventListener('click', () => (lastClick = performance.now()), true);
    const unlocked = new WeakSet<HTMLMediaElement>();
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (!unlocked.has(this)) {
        if (performance.now() - lastClick > 150) {
          return Promise.reject(new DOMException('play() was not started by a user gesture', 'NotAllowedError'));
        }
        unlocked.add(this);
      }
      return play.call(this);
    };
  });
}

/** Settings are saved on the device from Settings; these tests start from a saved set (see profile.spec.ts for the UI). */
async function seed(page: Page, settings: Record<string, unknown>) {
  await page.addInitScript((value) => {
    if (!localStorage.getItem('fas:sayback:settings')) localStorage.setItem('fas:sayback:settings', JSON.stringify(value));
  }, settings);
}
const pauses = (thinkingSec: number, practiceSec: number, delaySec: number) => ({ thinkingSec, practiceSec, delaySec });
const play = (page: Page) => page.getByRole('button', { name: 'Play', exact: true }).click();
const card = (page: Page) => page.locator('.card');

test('Play keeps going through the queue when the browser only allows gesture-unlocked audio', async ({ page }) => {
  await enforceGestureUnlock(page);
  await seed(page, pauses(0, 0, 0));
  await page.goto('/');
  await play(page);
  await expect(card(page)).toContainText('Good evening', { timeout: 20000 });
  await expect(card(page)).toContainText('Goodbye', { timeout: 20000 });
});

test('plays at least three entries in a row with short pauses', async ({ page }) => {
  await seed(page, pauses(0, 0, 1));
  await page.goto('/');
  await play(page);
  await expect(card(page)).toContainText('Good morning', { timeout: 15000 });
  await expect(card(page)).toContainText('Good evening', { timeout: 15000 });
  await expect(card(page)).toContainText('Goodbye', { timeout: 15000 });
});

test('max phrases ends the session after that many phrases', async ({ page }) => {
  await seed(page, { ...pauses(0, 0, 0), maxPhrases: 2 });
  await page.goto('/');
  await play(page);
  await expect(page.locator('.progress')).toContainText('Phrase 1 of 2');
  await expect(page.locator('.status')).toHaveText('Session complete: maximum phrases reached', { timeout: 20000 });
  await expect(card(page)).toContainText('Good morning');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('session timer lets the current phrase finish, then stops', async ({ page }) => {
  await seed(page, { ...pauses(0, 0, 0), sessionMinutes: 0.05 });
  await page.goto('/');
  await play(page);
  await expect(page.locator('.progress')).toContainText('left');
  await expect(page.locator('.status')).toHaveText('Session complete: time is up', { timeout: 20000 });
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('loop restarts from the first entry and the queue ends without it', async ({ page }) => {
  test.setTimeout(240000);
  await page.goto('/');
  await applyFilters(page, { topic: 'Numbers', type: 'phrase' });
  const count = await page.locator('ol li').count();
  expect(count).toBeGreaterThan(1);
  await page.evaluate((max) => localStorage.setItem('fas:sayback:settings', JSON.stringify({ thinkingSec: 0, practiceSec: 0, delaySec: 0, maxPhrases: max, loop: true })), count + 1);
  await page.reload();
  await applyFilters(page, { topic: 'Numbers', type: 'phrase' });
  await play(page);
  await expect(page.locator('.progress')).toContainText(`Phrase ${count + 1} of ${count + 1}`, { timeout: 180000 });
  await expect(page.locator('.status')).toHaveText('Session complete: maximum phrases reached', { timeout: 20000 });
});

test('without loop the session ends at the end of the queue', async ({ page }) => {
  await seed(page, pauses(0, 0, 0));
  await page.goto('/');
  await applyFilters(page, { topic: 'Directions', difficulty: 'advanced' });
  await play(page);
  await expect(page.locator('.status')).toHaveText('Queue complete', { timeout: 60000 });
});

test('pause, next, previous and stop work during continuous play', async ({ page }) => {
  await seed(page, pauses(5, 5, 5));
  await page.goto('/');
  await play(page);
  await expect(page.locator('.status')).toHaveText('Think', { timeout: 10000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(card(page)).toContainText('Good morning');
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(page.locator('.status')).toHaveText('Think', { timeout: 10000 });
  await page.getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(card(page)).toContainText('Hello');
  await stopSession(page);
  await expect(page.locator('.status')).toHaveText('Stopped');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

// sayback#52: a locked screen keeps playing the list.
test('hiding the page keeps playing', async ({ page }) => {
  await seed(page, pauses(5, 5, 5));
  await page.goto('/');
  await play(page);
  await expect(page.locator('.status')).toHaveText('Think', { timeout: 10000 });
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('.status')).not.toHaveText('Think', { timeout: 10000 });
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
});
