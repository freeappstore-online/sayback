import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
  await page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) => route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }));
});

test('failed phrase adds, edits and deletes preserve the draft and allow retry', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('fas:sayback:myPhrases')) localStorage.setItem('fas:sayback:myPhrases', JSON.stringify([
      { id: 'own_a', en: 'Tea', zh: '茶', pinyin: 'chá', topic: 'my-phrases', difficulty: '', type: 'word' },
    ]));
    const state = window as unknown as { denyPhraseWrites: boolean };
    state.denyPhraseWrites = true;
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'fas:sayback:myPhrases' && state.denyPhraseWrites) throw new DOMException('Storage unavailable', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await page.goto('/phrases');
  const rows = page.locator('.phrase-list li');
  await page.getByRole('button', { name: 'Add phrase', exact: true }).click();
  await page.getByLabel('English', { exact: true }).pressSequentially('Water');
  await page.getByLabel('Mandarin (characters)', { exact: true }).pressSequentially('水');
  await page.getByLabel('Pinyin', { exact: true }).fill('shuǐ');
  await page.getByRole('button', { name: 'Save phrase', exact: true }).click();
  const add = page.getByRole('dialog', { name: 'Add phrase', exact: true });
  await expect(add).toBeVisible();
  await expect(page.getByLabel('English', { exact: true })).toHaveValue('Water');
  await expect(page.getByRole('button', { name: 'Save phrase', exact: true })).toBeEnabled();
  await expect(rows).toHaveCount(1);
  await page.evaluate(() => { (window as unknown as { denyPhraseWrites: boolean }).denyPhraseWrites = false; });
  await page.getByRole('button', { name: 'Save phrase', exact: true }).click();
  await expect(add).toBeHidden();
  await expect(rows).toHaveCount(2);

  await page.evaluate(() => { (window as unknown as { denyPhraseWrites: boolean }).denyPhraseWrites = true; });
  await page.getByRole('button', { name: 'Edit Water', exact: true }).click();
  await page.getByLabel('English', { exact: true }).fill('Hot water');
  await page.getByRole('button', { name: 'Save phrase', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Edit phrase', exact: true })).toBeVisible();
  await expect(page.getByLabel('English', { exact: true })).toHaveValue('Hot water');
  await expect(rows.nth(1)).toContainText('Water');
  await expect(rows.nth(1)).not.toContainText('Hot water');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Delete Water', exact: true }).click();
  await page.getByRole('button', { name: 'Delete phrase', exact: true }).click();
  const deletion = page.getByRole('dialog', { name: 'Delete phrase', exact: true });
  await expect(deletion).toBeVisible();
  await expect(rows).toHaveCount(2);
  await page.evaluate(() => { (window as unknown as { denyPhraseWrites: boolean }).denyPhraseWrites = false; });
  await page.getByRole('button', { name: 'Delete phrase', exact: true }).click();
  await expect(deletion).toBeHidden();
  await expect(rows).toHaveCount(1);
  await page.reload();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Tea');
});

test('failed settings writes leave the saved setting selected', async ({ page }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'fas:sayback:settings') throw new DOMException('Storage unavailable', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await page.goto('/settings');
  const shuffle = page.getByRole('checkbox', { name: 'Shuffle', exact: true });
  await shuffle.click();
  await expect(shuffle).not.toBeChecked();
  await expect(page.getByText('Could not save settings on this device', { exact: true })).toBeVisible();
});

test('invalid saved history timestamps cannot crash History', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('fas:sayback:played', JSON.stringify([
    { id: 'hello', at: Date.now() }, { id: 'goodbye', at: 1e20 }, { id: '', at: 1 },
  ])));
  await page.goto('/history');
  await expect(page.getByTestId('played').locator('li')).toHaveCount(1);
  await expect(page.getByTestId('played')).toContainText('Hello');
  expect(errors).toEqual([]);
});

test('closing a phrase while pinyin is loading cancels the pending save', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  let requested!: (url: string) => void;
  const requestedUrl = new Promise<string>((resolve) => { requested = resolve; });
  await page.route('**/assets/esm-*.js', async (route) => {
    requested(route.request().url());
    await held;
    await route.continue();
  });
  await page.goto('/phrases');
  await page.getByRole('button', { name: 'Add phrase', exact: true }).click();
  await page.getByLabel('English', { exact: true }).fill('Water');
  await page.getByLabel('Mandarin (characters)', { exact: true }).fill('水');
  const url = await requestedUrl;
  await page.getByRole('button', { name: 'Save phrase', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save phrase', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  release();
  // Wait for the same lazy module promise that was holding the form's save.
  await page.evaluate(async (moduleUrl) => { await import(/* @vite-ignore */ moduleUrl); }, url);
  await expect(page.getByText('You have not added any phrases yet.')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('fas:sayback:myPhrases'))).toBeNull();
});

test('failed pinyin loading leaves the draft editable and manual pinyin can be saved', async ({ page }) => {
  await page.route('**/assets/esm-*.js', (route) => route.abort());
  await page.goto('/phrases');
  await page.getByRole('button', { name: 'Add phrase', exact: true }).click();
  await page.getByLabel('English', { exact: true }).fill('Water');
  await page.getByLabel('Mandarin (characters)', { exact: true }).fill('水');
  await expect(page.getByText('Could not fill in pinyin. Enter it yourself or try again.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save phrase', exact: true }).click();
  await expect(page.getByText('Could not save this phrase. Check the pinyin and try again.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save phrase', exact: true })).toBeEnabled();
  await page.getByLabel('Pinyin', { exact: true }).fill('shuǐ');
  await page.getByRole('button', { name: 'Save phrase', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Add phrase', exact: true })).toBeHidden();
  await expect(page.locator('.phrase-list li')).toContainText('Water');
});

test('a refused History clear preserves its in-memory items when revisiting the page', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('fas:sayback:played', JSON.stringify([{ id: 'hello', at: Date.now() }]));
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'fas:sayback:played') throw new DOMException('Storage unavailable', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await page.goto('/history');
  await page.getByRole('button', { name: 'Clear history', exact: true }).click();
  await expect(page.getByText('Could not clear the history', { exact: true })).toBeVisible();
  await expect(page.getByTestId('played').locator('li')).toHaveCount(1);
  const nav = page.getByRole('navigation', { name: 'Main' });
  await nav.getByRole('link', { name: 'Practice', exact: true }).click();
  await nav.getByRole('link', { name: 'History', exact: true }).click();
  await expect(page.getByTestId('played').locator('li')).toHaveCount(1);
});
