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

declare global {
  interface Window { __offlineNetwork: { hang: boolean; started: number; aborted: number } }
}

async function holdRecording(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    window.__offlineNetwork = { hang: true, started: 0, aborted: 0 };
    const original = window.fetch;
    window.fetch = (input, options) => {
      if (String(input).endsWith('/hello-en.m4a')) {
        window.__offlineNetwork.started++;
        if (window.__offlineNetwork.hang) return new Promise<Response>((_resolve, reject) => {
          const cancelled = () => { window.__offlineNetwork.aborted++; reject(new DOMException('Cancelled', 'AbortError')); };
          if (options?.signal?.aborted) cancelled();
          else options?.signal?.addEventListener('abort', cancelled, { once: true });
        });
      }
      return original(input, options);
    };
  });
}

test('a recording that never responds times out and a retry can finish', async ({ page }) => {
  await holdRecording(page);
  await page.clock.install();
  await page.goto('/settings');
  const status = page.getByTestId('offline-status');
  const download = page.getByRole('button', { name: 'Download all for offline', exact: true });
  await expect(download).toBeEnabled();
  await download.click();
  await expect.poll(() => page.evaluate(() => window.__offlineNetwork.started)).toBe(1);
  await expect(download).toBeDisabled();
  await page.clock.fastForward(31_000);
  await expect.poll(() => page.evaluate(() => window.__offlineNetwork.aborted)).toBe(1);
  await expect(status).toContainText('1 recording could not be downloaded.');
  await expect(download).toBeEnabled();
  await page.evaluate(() => { window.__offlineNetwork.hang = false; });
  await download.click();
  await expect(status).toHaveText(/^All \d+ recordings are saved on this device$/);
});

test('leaving Settings cancels its download instead of leaving an overlapping background batch', async ({ page }) => {
  await holdRecording(page);
  await page.goto('/settings');
  const download = page.getByRole('button', { name: 'Download all for offline', exact: true });
  await expect(download).toBeEnabled();
  await download.click();
  await expect.poll(() => page.evaluate(() => window.__offlineNetwork.started)).toBe(1);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Practice', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__offlineNetwork.aborted)).toBe(1);
  await page.evaluate(() => { window.__offlineNetwork.hang = false; });
  await page.locator('header').getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(download).toBeEnabled();
  await download.click();
  await expect(page.getByTestId('offline-status')).toHaveText(/^All \d+ recordings are saved on this device$/);
  expect(await page.evaluate(() => window.__offlineNetwork.started)).toBe(2);
});
