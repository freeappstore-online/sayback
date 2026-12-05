import { expect, test, type Page } from '@playwright/test';
import { applyFilters } from './filters';

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ context }) => {
  await context.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) => route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }));
});

async function addPhrase(page: Page, en: string, zh: string, pinyin: string) {
  await page.getByRole('button', { name: 'Add phrase', exact: true }).click();
  await page.getByLabel('English', { exact: true }).fill(en);
  await page.getByLabel('Mandarin (characters)', { exact: true }).fill(zh);
  await page.getByLabel('Pinyin', { exact: true }).fill(pinyin);
  await page.getByRole('button', { name: 'Save phrase', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Add phrase', exact: true })).toBeHidden();
}

test('favorites changed in two tabs preserve additions and do not restore another tab removals', async ({ page, context }) => {
  const other = await context.newPage();
  await page.goto('/');
  await other.goto('/');
  await page.locator('.card').getByRole('button', { name: 'Add to favorites', exact: true }).click();
  await other.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(other.locator('.card .english .say')).toHaveText('Good morning');
  await other.locator('.card').getByRole('button', { name: 'Add to favorites', exact: true }).click();
  await page.reload();
  await applyFilters(page, { topic: 'Favorites' });
  await expect(page.getByTestId('topbar-progress')).toHaveText('1/2');
  await expect(page.locator('.practice ol')).toContainText('Hello');
  await expect(page.locator('.practice ol')).toContainText('Good morning');
  await page.locator('.card').getByRole('button', { name: 'Remove from favorites', exact: true }).click();
  // Other still holds an older list containing both cards. Removing its card must not restore Hello.
  await other.locator('.card').getByRole('button', { name: 'Remove from favorites', exact: true }).click();
  await page.reload();
  await expect(page.locator('.card')).toContainText('No favorites match these filters.');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('fas:sayback:favorites')!))).toEqual([]);
});

test('settings changed in another tab survive an unrelated patch, and numeric limits stay consistent after reload', async ({ page, context }) => {
  const other = await context.newPage();
  await page.goto('/settings');
  await other.goto('/settings');
  await page.getByRole('checkbox', { name: 'Show pinyin', exact: true }).uncheck();
  await other.getByRole('checkbox', { name: 'Shuffle', exact: true }).check();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Show pinyin', exact: true })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Shuffle', exact: true })).toBeChecked();
  const maximum = page.getByLabel('Maximum phrases', { exact: false });
  await maximum.fill('99999');
  await expect(maximum).toHaveValue('999');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('fas:sayback:settings')!).maxPhrases)).toBe(999);
  await page.reload();
  await expect(maximum).toHaveValue('999');
});

test('phrase changes in two tabs preserve unrelated entries and cannot resurrect a deleted edit', async ({ page, context }) => {
  const other = await context.newPage();
  await page.goto('/phrases');
  await other.goto('/phrases');
  await addPhrase(page, 'Water', '水', 'shuǐ');
  await addPhrase(other, 'Tea', '茶', 'chá');
  await page.reload();
  await expect(page.locator('.phrase-list li')).toHaveCount(2);
  await page.getByRole('button', { name: 'Edit Water', exact: true }).click();
  await page.getByLabel('English', { exact: true }).fill('Warm water');
  await other.reload();
  await other.getByRole('button', { name: 'Delete Water', exact: true }).click();
  await other.getByRole('button', { name: 'Delete phrase', exact: true }).click();
  await expect(other.getByRole('dialog', { name: 'Delete phrase', exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Save phrase', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Edit phrase', exact: true })).toBeVisible();
  await expect(page.getByLabel('English', { exact: true })).toHaveValue('Warm water');
  await expect(page.getByText('This phrase was deleted in another tab. Copy your draft into a new phrase.', { exact: true })).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('fas:sayback:myPhrases')!) as Array<{ en: string }>);
  expect(saved.map((entry) => entry.en)).toEqual(['Tea']);
});

test('an incompatible saved conversation is cleared before restoring the queue', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fas:sayback:position', JSON.stringify({
    topic: 'health', difficulty: 'beginner', type: ['conversation'], conversation: 'doctor', audio: [], index: 5, id: 'doctor-6',
  })));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'At the pharmacy', exact: true })).toBeVisible();
  await expect(page.getByTestId('topbar-progress')).toHaveText('1/8');
  await page.getByRole('button', { name: /^Filters/ }).click();
  await expect(page.getByRole('dialog', { name: 'Filters' }).getByRole('group', { name: 'Conversation', exact: true }).getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true');
});
