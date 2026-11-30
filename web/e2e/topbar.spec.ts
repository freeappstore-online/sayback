import { test, expect, type Page } from '@playwright/test';

test.beforeEach(({ page }) =>
  page.route('**/v1/apps/sayback/generation/sets/*/manifest', (route) =>
    route.fulfill({ json: { artifacts: [] }, headers: { 'access-control-allow-origin': '*' } }),
  ),
);

const seed = (page: Page) =>
  page.addInitScript(() => {
    if (!localStorage.getItem('fas:sayback:settings')) localStorage.setItem('fas:sayback:settings', JSON.stringify({ thinkingSec: 0, practiceSec: 1, delaySec: 0 }));
  });
const header = (page: Page) => page.locator('header');

test('the top bar holds the controls, every button has a name, a tooltip and a 44px target', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto('/');
  for (const name of ['Previous', 'Play', 'Next', 'Replay', 'Stop', 'Filters']) {
    const b = header(page).getByRole('button', { name, exact: true });
    await expect(b).toBeVisible();
    await expect(b).toHaveAttribute('title', name);
    const box = (await b.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  // No text buttons are left on the practice screen except the queue rows.
  await expect(page.locator('.practice button:not(ol button)')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/topbar-desktop.png' });
});

test('playback is driven from the top bar with the keyboard only', async ({ page }) => {
  await seed(page);
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto('/');
  const bar = header(page).getByRole('group', { name: 'Playback' });
  const progress = page.getByTestId('topbar-progress');
  await expect(progress).toHaveText(/^1\//);

  // Tab to Play, press Enter: playback starts, the toggle becomes Pause.
  await page.locator('body').focus();
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    if ((await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))) === 'Play') break;
  }
  await page.keyboard.press('Enter');
  await expect(bar.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(page.locator('.status')).toHaveText('Speaking source');

  await bar.getByRole('button', { name: 'Pause', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(bar.getByRole('button', { name: 'Resume', exact: true })).toBeVisible();

  await bar.getByRole('button', { name: 'Next', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(progress).toHaveText(/^2\//);
  await bar.getByRole('button', { name: 'Previous', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(progress).toHaveText(/^1\//);

  await bar.getByRole('button', { name: 'Stop', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(bar.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect(page.locator('.status')).toHaveText('Stopped');
});

test('the filter sheet traps focus, closes on Escape, applies and shows a badge', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto('/');
  const open = header(page).getByRole('button', { name: 'Filters', exact: true });
  await open.focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Filters' });
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(open).toBeFocused();

  await page.keyboard.press('Enter');
  // Focus stays inside the sheet however long we tab.
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'))).toBe(true);
  }
  await sheet.getByRole('group', { name: 'Topic' }).getByRole('button', { name: 'Food and drink', exact: true }).click();
  await sheet.getByRole('group', { name: 'Type' }).getByRole('button', { name: 'word', exact: true }).click();
  // Nothing changes until it is applied.
  await expect(page.getByTestId('topbar-progress')).toHaveText(/^1\/(\d+)$/);
  const before = await page.locator('ol li').count();
  await page.screenshot({ path: 'test-results/topbar-filter-sheet-desktop.png' });
  await sheet.getByRole('button', { name: 'Apply filters' }).click();
  await expect(sheet).toBeHidden();
  const after = await page.locator('ol li').count();
  expect(after).toBeLessThan(before);
  const badged = header(page).getByRole('button', { name: 'Filters, 2 active' });
  await expect(badged).toBeVisible();
  await expect(badged.locator('.icon-btn-badge')).toHaveText('2');
  await expect(page.locator('.card')).toContainText('Water');

  // Reset clears the draft; closing discards it.
  await badged.click();
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await page.getByRole('button', { name: 'Close filters' }).click();
  await expect(header(page).getByRole('button', { name: 'Filters, 2 active' })).toBeVisible();
});

test('on a phone the bar fits at 390px and 360px, with Replay and Stop in the overflow menu', async ({ page }) => {
  await seed(page);
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    const bar = header(page);
    const box = (await bar.boundingBox())!;
    expect(box.height).toBeLessThan(70); // one row
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    for (const name of ['Previous', 'Play', 'Next', 'Filters', 'More controls']) await expect(bar.getByRole('button', { name, exact: true })).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Replay', exact: true })).toBeHidden();
    await expect(bar.getByRole('button', { name: 'Stop', exact: true })).toBeHidden();
    if (width === 390) await page.screenshot({ path: 'test-results/topbar-390.png' });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await header(page).getByRole('button', { name: 'Play', exact: true }).click();
  await expect(header(page).getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await header(page).getByRole('button', { name: 'More controls' }).click();
  await page.screenshot({ path: 'test-results/topbar-390-menu.png' });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeHidden();
  await header(page).getByRole('button', { name: 'More controls' }).click();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.locator('.status')).toHaveText('Stopped');
  await expect(header(page).getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('the filter sheet at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await header(page).getByRole('button', { name: 'Filters', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible();
  await page.screenshot({ path: 'test-results/topbar-filter-sheet-390.png' });
});

test('the controls stay in view while the queue scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await page.goto('/');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const play = header(page).getByRole('button', { name: 'Play', exact: true });
  expect((await play.boundingBox())!.y).toBeGreaterThanOrEqual(0);
  await expect(play).toBeInViewport();
});

test('Profile has no text buttons of its own: Clear history is an icon button', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fas:sayback:history', JSON.stringify([{ at: '2026-01-01T00:00:00.000Z', matched: 1, close: 0, missed: 0, practise: [] }])));
  await page.goto('/profile');
  const clear = page.getByRole('button', { name: 'Clear history' });
  await expect(clear).toHaveAttribute('title', 'Clear history');
  await expect(clear).toHaveText('');
});
