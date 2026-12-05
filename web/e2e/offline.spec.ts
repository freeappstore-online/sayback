import { expect, test } from '@playwright/test';

declare global {
  interface Window { __offlineCache: { mode: 'ready' | 'check-error' | 'lookup-error'; saved: boolean } }
}

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
  await page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) => route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }));
  await page.route(/\/audio\/(?:human|en-zh-v1)\/hello-en\.m4a$/, (route) => route.fulfill({ body: 'test recording', contentType: 'audio/mp4' }));
  await page.addInitScript(() => {
    window.__offlineCache ??= { mode: 'ready', saved: false };
    Object.defineProperty(window, 'caches', { value: {
      match: async (input: string) => {
        const target = input.endsWith('/hello-en.m4a');
        if (window.__offlineCache.mode === 'check-error' || (window.__offlineCache.mode === 'lookup-error' && target)) throw new DOMException('Cache storage refused', 'SecurityError');
        return target && !window.__offlineCache.saved ? undefined : new Response('saved');
      },
      open: async () => ({ put: async () => { window.__offlineCache.saved = true; } }),
    }, configurable: true });
  });
});

test('the offline checker reports refused cache access and can retry without reloading Settings', async ({ page }) => {
  await page.addInitScript(() => { window.__offlineCache ??= { mode: 'check-error', saved: false }; window.__offlineCache.mode = 'check-error'; });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/settings');
  const status = page.getByTestId('offline-status');
  await expect(status).toHaveText('Could not check saved recordings on this device. Please try again.');
  await page.evaluate(() => { window.__offlineCache.mode = 'ready'; });
  await page.getByRole('button', { name: 'Retry checking saved recordings' }).click();
  await expect(status).toHaveText(/^\d+ of \d+ recordings are saved on this device$/);
  const download = page.getByRole('button', { name: 'Download all for offline', exact: true });
  await expect(download).toBeEnabled();
  await download.click();
  await expect(status).toHaveText(/^All \d+ recordings are saved on this device$/);
  await expect(download).toBeDisabled();
  expect(errors).toEqual([]);
});

test('a cache lookup failure during download releases the button and a second attempt succeeds', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/settings');
  const status = page.getByTestId('offline-status');
  const download = page.getByRole('button', { name: 'Download all for offline', exact: true });
  await expect(download).toBeEnabled();
  await page.evaluate(() => { window.__offlineCache.mode = 'lookup-error'; });
  await download.click();
  await expect(status).toContainText('1 recording could not be downloaded.');
  await expect(download).toBeEnabled();
  await page.evaluate(() => { window.__offlineCache.mode = 'ready'; });
  await download.click();
  await expect(status).toHaveText(/^All \d+ recordings are saved on this device$/);
  expect(errors).toEqual([]);
});
