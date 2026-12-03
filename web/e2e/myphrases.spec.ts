import { test, expect, type Page } from '@playwright/test';
import { applyFilters } from './filters';

// My phrases (sayback#26). The service worker is blocked so the routes below apply.
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
test.beforeEach(({ page }) =>
  page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) =>
    route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }),
  ),
);

const form = (page: Page) => page.getByRole('dialog', { name: /phrase$/ });

async function add(page: Page, en: string, zh: string, extra: { type?: string; difficulty?: string } = {}) {
  await page.getByRole('button', { name: 'Add phrase', exact: true }).click();
  await page.getByLabel('English').pressSequentially(en);
  await page.getByLabel('Mandarin (characters)').pressSequentially(zh);
  if (extra.type) await page.getByLabel('Type').selectOption(extra.type);
  if (extra.difficulty) await page.getByLabel('Difficulty (optional)').selectOption(extra.difficulty);
  await page.getByRole('button', { name: 'Save phrase' }).click();
}

test('add with keyboard typing, pinyin pre-fill, validation, edit, reload and delete', async ({ page }) => {
  await page.goto('/phrases');
  await expect(page.getByText('You have not added any phrases yet.')).toBeVisible();

  // Validation: both texts required, the Mandarin needs Chinese characters.
  await page.getByRole('button', { name: 'Add phrase', exact: true }).click();
  await page.getByRole('button', { name: 'Save phrase' }).click();
  await expect(page.getByText('Enter the English text.')).toBeVisible();
  await expect(page.getByText('Enter the Mandarin text.')).toBeVisible();
  await expect(page.getByLabel('English')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('English').pressSequentially('How are you');
  await page.getByLabel('Mandarin (characters)').pressSequentially('hello');
  await page.getByRole('button', { name: 'Save phrase' }).click();
  await expect(page.getByText('The Mandarin text must contain Chinese characters.')).toBeVisible();
  await expect(form(page)).toBeVisible();

  // The pinyin follows the characters; it stays editable.
  await page.getByLabel('Mandarin (characters)').clear();
  await page.getByLabel('Mandarin (characters)').pressSequentially('你好吗');
  await expect(page.getByLabel('Pinyin')).toHaveValue('nǐ hǎo ma');
  await page.getByLabel('Type').selectOption('phrase');
  await page.getByLabel('Difficulty (optional)').selectOption('beginner');
  await page.screenshot({ path: 'test-results/myphrases-390-form.png' });
  await page.keyboard.press('Enter');
  await expect(form(page)).toBeHidden();
  const row = page.locator('.phrase-list li');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('How are you');
  await expect(row).toContainText('你好吗');
  await expect(row).toContainText('nǐ hǎo ma');

  await add(page, 'Water', '水', { type: 'word' });
  await expect(row).toHaveCount(2);
  await page.screenshot({ path: 'test-results/myphrases-390-list.png' });

  // Edit: a hand-typed pinyin is kept.
  await page.getByRole('button', { name: 'Edit Water' }).click();
  await expect(page.getByLabel('English')).toHaveValue('Water');
  await page.getByLabel('English').fill('Hot water');
  await page.getByLabel('Pinyin').fill('rè shuǐ');
  await page.getByRole('button', { name: 'Save phrase' }).click();
  await expect(row.nth(1)).toContainText('Hot water');
  await expect(row.nth(1)).toContainText('rè shuǐ');

  // Stored on this device: it survives a reload.
  await page.reload();
  await expect(row).toHaveCount(2);
  await expect(row.nth(1)).toContainText('Hot water');

  // Delete asks first.
  await page.getByRole('button', { name: 'Delete Hot water' }).click();
  await page.getByRole('button', { name: 'Keep phrase' }).click();
  await expect(row).toHaveCount(2);
  await page.getByRole('button', { name: 'Delete Hot water' }).click();
  await page.getByRole('button', { name: 'Delete phrase', exact: true }).click();
  await expect(row).toHaveCount(1);
  await page.reload();
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('How are you');
});

test('own phrases are reachable from Settings and the tab bar, and filter under My phrases', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fas:sayback:myPhrases', JSON.stringify([
    { id: 'own_a', en: 'Good luck', zh: '祝你好运', pinyin: 'zhù nǐ hǎo yùn', topic: 'my-phrases', difficulty: '', type: 'phrase' },
    { id: 'own_b', en: 'Tea', zh: '茶', pinyin: 'chá', topic: 'my-phrases', difficulty: 'beginner', type: 'word' },
  ])));
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Open My phrases' }).click();
  await expect(page).toHaveURL(/\/phrases$/);
  await expect(page.locator('.phrase-list li')).toHaveCount(2);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Practice' }).click();
  await applyFilters(page, { topic: 'My phrases' });
  await expect(page.getByTestId('topbar-progress')).toHaveText('1/2');
  await expect(page.locator('.card')).toContainText('Good luck');
  await expect(page.locator('.card')).toContainText('祝你好运');
  await applyFilters(page, { type: 'word' });
  await expect(page.locator('.card')).toContainText('Tea');
  await expect(page.getByTestId('topbar-progress')).toHaveText('1/1');
  await page.screenshot({ path: 'test-results/myphrases-390-practice.png' });
});

test('own phrases play with the browser voice and ask for no recording', async ({ page }) => {
  const recordings: string[] = [];
  page.on('request', (r) => { if (/\/audio\/|\/generation\/artifacts\//.test(r.url())) recordings.push(r.url()); });
  await page.addInitScript(() => {
    const spoken: string[] = [];
    (window as unknown as { __spoken: string[] }).__spoken = spoken;
    Object.defineProperty(window, 'speechSynthesis', { value: {
      // A plain object cannot be assigned as utterance.voice, so the mock offers none.
      getVoices: () => [],
      cancel() {}, pause() {}, resume() {},
      speak(u: SpeechSynthesisUtterance) { if (!u.text) return; spoken.push(`${u.lang}:${u.text}`); setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 100); },
    } });
    localStorage.setItem('fas:sayback:settings', JSON.stringify({ thinkingSec: 0, practiceSec: 0, delaySec: 0, maxPhrases: 1 }));
    localStorage.setItem('fas:sayback:position', JSON.stringify({ topic: 'my-phrases' }));
    localStorage.setItem('fas:sayback:myPhrases', JSON.stringify([{ id: 'own_a', en: 'Good luck', zh: '祝你好运', pinyin: 'zhù nǐ hǎo yùn', topic: 'my-phrases', difficulty: '', type: 'phrase' }]));
  });
  await page.goto('/');
  await expect(page.locator('.card')).toContainText('Good luck');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Recordings and audio credits' }).click();
  await expect(page.locator('.source')).toHaveText('Audio: browser voice');
  await expect(page.locator('.status')).toHaveText('Session complete: maximum phrases reached', { timeout: 15000 });
  expect(await page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken)).toEqual(['en-US:Good luck', 'zh-CN:祝你好运']);
  expect(recordings).toEqual([]);
});

// sayback#27: the position outlives Practice, so a queue that got shorter starts again at the top; the history names own phrases.
test('a shorter queue starts at the top again, and the history names own phrases', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('fas:sayback:myPhrases')) return;
    localStorage.setItem('fas:sayback:myPhrases', JSON.stringify([
      { id: 'own_a', en: 'Good luck', zh: '祝你好运', pinyin: 'zhù nǐ hǎo yùn', topic: 'my-phrases', difficulty: '', type: 'phrase' },
      { id: 'own_b', en: 'Tea', zh: '茶', pinyin: 'chá', topic: 'my-phrases', difficulty: 'beginner', type: 'word' },
    ]));
    localStorage.setItem('fas:sayback:position', JSON.stringify({ topic: 'my-phrases' }));
    localStorage.setItem('fas:sayback:history', JSON.stringify([{ at: '2026-01-01T00:00:00.000Z', matched: 0, close: 0, missed: 1, practise: ['own_b'] }]));
  });
  await page.goto('/');
  await page.locator('.bottom-bar').getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByTestId('topbar-progress')).toHaveText('2/2');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'My phrases' }).click();
  await page.getByRole('button', { name: 'Delete Tea' }).click();
  await page.getByRole('button', { name: 'Delete phrase', exact: true }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Practice' }).click();
  await expect(page.locator('.card')).toContainText('Good luck');
  await expect(page.getByTestId('topbar-progress')).toHaveText('1/1');
  await expect(page.locator('.bottom-bar').getByRole('button', { name: 'Play', exact: true })).toBeEnabled();

  await page.addInitScript(() => localStorage.setItem('fas:sayback:myPhrases', JSON.stringify([
    { id: 'own_b', en: 'Tea', zh: '茶', pinyin: 'chá', topic: 'my-phrases', difficulty: 'beginner', type: 'word' },
  ])));
  await page.goto('/settings');
  await expect(page.getByTestId('check-history')).toContainText('Practise again: Tea');
});
