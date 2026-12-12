import {test, expect, type Page} from '@playwright/test'; import {readFileSync} from 'node:fs';
import {applyFilters} from './filters';
const config=JSON.parse(readFileSync(new URL('../src/audio/config.json',import.meta.url),'utf8')) as {sets:{communitySet:string}[]};
// Human recordings (sayback#23) play before the bundled file; the card names the one a clip falls back to.
const human=JSON.parse(readFileSync(new URL('../src/audio/human.json',import.meta.url),'utf8')) as Record<string,{speaker:string}>;
const fallbackLabel=(key:string)=>human[key]?`human recording by ${human[key].speaker}`:'bundled recording';
// No test reaches the real platform: by default the manifests are empty, so the human or bundled recordings play.
test.beforeEach(({page})=>page.route('**/v1/apps/sayback/generation/sets/*/manifest',route=>route.fulfill({json:{artifacts:[]},headers:{'access-control-allow-origin':'*'}})));
test('recorded audio plays, filters and pauses at mobile size', async ({page})=>{
 await page.goto('/'); await applyFilters(page,{topic:'Food and drink'}); await expect(page.locator('.card')).toContainText('Water'); await expect(page.locator('.card')).toContainText('水');
 const response=page.waitForResponse(r=>/\/audio\/(en-zh-v1|human)\/water-en\.m4a/.test(r.url()) && r.ok()); await page.getByRole('button',{name:'Play',exact:true}).click(); await response; await expect(page.locator('.status')).toHaveText('Speaking source'); await page.getByRole('button',{name:'Pause',exact:true}).click(); await expect(page.getByRole('button',{name:'Resume'})).toBeVisible(); expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});
test('app shell, phrase pack and recordings reload offline', async ({page,context})=>{ await page.goto('/'); await page.evaluate(()=>navigator.serviceWorker.ready); await page.reload(); await context.setOffline(true); await page.reload(); await expect(page.locator('.card')).toContainText('你好'); const status=await page.evaluate(async()=> (await fetch('/audio/en-zh-v1/hello-zh.m4a')).status); expect(status).toBe(200); });
test('real audio advances through source, thinking, target and practice', async ({page})=>{
 await page.addInitScript(()=>localStorage.setItem('fas:sayback:settings',JSON.stringify({thinkingSec:1,practiceSec:1,delaySec:1}))); await page.goto('/'); await page.getByRole('button',{name:'Play',exact:true}).click(); await expect(page.locator('.status')).toHaveText('Speaking source'); await expect(page.locator('.status')).toHaveText('Think', {timeout:10000}); await expect(page.locator('.status')).toHaveText('Speaking target', {timeout:10000}); await expect(page.locator('.status')).toHaveText('Practice aloud', {timeout:10000}); await expect(page.locator('.card')).toContainText('Good morning', {timeout:10000});
});

// Platform recordings (sayback#2). The manifest and the recording are mocked, so these run once
// the community-generation workflow has recorded the sets' ids in src/audio/config.json.
const sets = config.sets.filter((set) => set.communitySet);
const artifact = 'https://api.freeappstore.online/v1/apps/sayback/generation/artifacts/job-hello-en?v=1';
const cors = { 'access-control-allow-origin': '*' };

async function mockPlatform(page: Page, artifacts: unknown[]) {
  await page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) =>
    route.fulfill({ json: { artifacts }, headers: cors }),
  );
}

test.describe('platform recordings', () => {
  test.skip(sets.length === 0, 'no community job set ids recorded yet');

  test('plays a platform recording when the manifest has one, else the bundled one', async ({ page }) => {
    await mockPlatform(page, [{ key: 'hello-en', url: artifact }]);
    await page.route(artifact, (route) =>
      route.fulfill({ body: readFileSync(new URL('../public/audio/en-zh-v1/hello-en.m4a', import.meta.url)), contentType: 'audio/mp4', headers: cors }),
    );
    const fetched = page.waitForResponse((r) => r.url() === artifact && r.ok());
    await page.goto('/');
    await fetched;
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.locator('.status')).toHaveText('Speaking source');
    await page.getByRole('button', { name: 'Recordings and audio credits' }).click();
    await expect(page.locator('.source')).toHaveText('Audio: Kokoro v1.0 · af_heart (platform)');
    await expect(page.locator('.status')).toHaveText('Speaking target', { timeout: 15000 });
    await expect(page.locator('.source')).toHaveText(`Audio: ${fallbackLabel('hello-zh')}`);
  });

  test('falls back to the human or bundled recording when the platform file is unreachable', async ({ page }) => {
    await mockPlatform(page, [{ key: 'hello-en', url: artifact }]);
    await page.route(artifact, (route) => route.abort());
    await page.goto('/');
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.locator('.status')).toHaveText('Think', { timeout: 15000 });
    await page.getByRole('button', { name: 'Recordings and audio credits' }).click();
    await expect(page.locator('.source')).toHaveText(`Audio: ${fallbackLabel('hello-en')}`);
  });

  // sayback#25: with no platform recording and no bundled file, the browser's own voice speaks the text.
  // The service worker would serve the precached bundled file past the route, so it is blocked here.
  test.describe(() => { test.use({ serviceWorkers: 'block' }); test('falls back to the browser voice when no recording can be played', async ({ page }) => {
    await mockPlatform(page, []);
    await page.route('**/audio/en-zh-v1/hello-*.m4a', (route) => route.fulfill({ status: 404 }));
    await page.route('**/audio/human/hello-*.m4a', (route) => route.fulfill({ status: 404 }));
    await page.addInitScript(() => {
      const spoken: string[] = [];
      (window as unknown as { __spoken: string[] }).__spoken = spoken;
      Object.defineProperty(window, 'speechSynthesis', { value: {
        // A plain object cannot be assigned as utterance.voice, so the mock offers none.
        getVoices: () => [],
        cancel() {}, pause() {}, resume() {},
        speak(u: SpeechSynthesisUtterance) { if (!u.text) return; spoken.push(`${u.lang}:${u.text}`); setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 300); },
      } });
    });
    await page.addInitScript(() => localStorage.setItem('fas:sayback:settings', JSON.stringify({ thinkingSec: 0, practiceSec: 0, delaySec: 0, maxPhrases: 1 })));
    await page.goto('/');
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.getByRole('button', { name: 'Recordings and audio credits' }).click();
    await expect(page.locator('.source')).toHaveText('Audio: browser voice');
    await expect(page.locator('.status')).toHaveText('Session complete: maximum phrases reached', { timeout: 15000 });
    expect(await page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken)).toEqual(['en-US:Hello', 'zh-CN:你好']);
  }); });
});

// Download all for offline (sayback#10): a recording that is not precached is saved by the Settings action and then plays offline.
test('Download all for offline saves the non-core recordings', async ({ page, context }) => {
  test.setTimeout(300000);
  // No platform recordings, so the bundled file is the one saved, however far the platform's generation has got.
  await context.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { artifacts: [] } }));
  await page.goto('/settings');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  const status = page.getByTestId('offline-status');
  await expect(status).toContainText('recordings are saved on this device');
  await page.getByRole('button', { name: 'Download all for offline' }).click();
  await expect(status).toContainText(/^All \d+ recordings are saved/, { timeout: 240000 });
  await context.setOffline(true);
  const code = await page.evaluate(async () => (await fetch('/audio/en-zh-v1/where-is-the-nearest-subway-station-en.m4a')).status);
  expect(code).toBe(200);
  await context.setOffline(false);
});

// sayback#70: the audio element's Range request cannot be cached, so playing must also store the whole file.
test('a bundled recording that was played is saved for offline', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await applyFilters(page, { topic: 'Sayings and idioms' });
  const saved = () => page.evaluate(async () => (await (await caches.open('sayback-audio-v1')).keys()).map((r) => r.url));
  expect(await saved()).toEqual([]);
  await page.locator('.card button.say').first().click();
  await expect.poll(saved, { timeout: 15000 }).toHaveLength(1);
  const [url] = await saved();
  await context.setOffline(true);
  const played = await page.evaluate((src) => new Promise<string>((resolve) => {
    const audio = new Audio(src);
    audio.onended = () => resolve('ended');
    audio.onerror = () => resolve('error');
    audio.play().catch((e) => resolve(String(e)));
  }), url);
  expect(played).toBe('ended');
  await context.setOffline(false);
});

test('the filters list the topics of the pack', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /^Filters/ }).click();
  const topics = page.getByRole('dialog', { name: 'Filters' }).getByRole('group', { name: 'Topic' });
  for (const name of ['Directions', 'Shopping', 'Time and dates', 'Sayings and idioms']) await expect(topics.getByRole('button', { name, exact: true })).toBeVisible();
});
