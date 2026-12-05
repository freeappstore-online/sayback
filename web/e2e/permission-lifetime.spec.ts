import { expect, test } from '@playwright/test';

declare global {
  interface Window { __latePermission: { requests: number; stopped: number; complete: () => void } }
}

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
  await page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) => route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }));
});

for (const granted of [true, false]) {
  test(`a late microphone ${granted ? 'grant' : 'refusal'} cannot change settings after navigation`, async ({ page }) => {
    await page.addInitScript((grant) => {
      window.__latePermission = { requests: 0, stopped: 0, complete() {} };
      Object.defineProperty(window, 'SpeechRecognition', { value: class {}, configurable: true });
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
        getUserMedia: () => {
          const state = window.__latePermission;
          state.requests++;
          const stream = { getTracks: () => [{ stop: () => { state.stopped++; } }] };
          if (state.requests > 1) return Promise.resolve(stream);
          return new Promise((resolve, reject) => {
            state.complete = () => grant ? resolve(stream) : reject(new DOMException('Denied', 'NotAllowedError'));
          });
        },
      } });
    }, granted);
    await page.goto('/settings');
    const name = granted ? 'Wait for a spoken command instead of moving on' : 'Listen to me say the phrase and compare it';
    const toggle = page.getByRole('checkbox', { name, exact: true });
    await toggle.click();
    await expect(toggle).toBeDisabled();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Practice', exact: true }).click();
    await page.evaluate(() => window.__latePermission.complete());
    if (granted) await expect.poll(() => page.evaluate(() => window.__latePermission.stopped)).toBe(1);
    await page.locator('header').getByRole('link', { name: 'Settings', exact: true }).click();
    await expect(toggle).not.toBeChecked();
    await expect(toggle).toBeEnabled();
    await expect(page.getByText(/Microphone access was refused/)).toHaveCount(0);
    await toggle.click();
    await expect(toggle).toBeChecked();
    expect(await page.evaluate(() => window.__latePermission.requests)).toBe(2);
    expect(await page.evaluate(() => window.__latePermission.stopped)).toBe(granted ? 2 : 1);
    await page.reload();
    await expect(toggle).toBeChecked();
  });
}
