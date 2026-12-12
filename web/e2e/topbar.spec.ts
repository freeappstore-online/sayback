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
  await expect(page.locator('.practice button:not(ol button):not(.chips button):not(.recordings button):not(.icon-btn):not(.say)')).toHaveCount(0);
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

test('the filter sheet applies immediately, traps focus and remembers changes after closing', async ({ page }) => {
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
  const before = await page.locator('ol li').count();
  await expect(sheet.getByRole('button', { name: /Apply|Save/ })).toHaveCount(0);
  await sheet.getByRole('group', { name: 'Topic' }).getByRole('button', { name: 'Food and drink', exact: true }).click();
  await sheet.getByRole('group', { name: 'Type' }).getByRole('button', { name: 'word', exact: true }).click();
  // The queue changes while the dialog remains open.
  await expect(page.locator('.card')).toContainText('Water');
  expect(await page.locator('ol li').count()).toBeLessThan(before);
  await expect(sheet).toBeVisible();
  await page.screenshot({ path: 'test-results/topbar-filter-sheet-desktop.png' });
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  const after = await page.locator('ol li').count();
  expect(after).toBeLessThan(before);
  const badged = header(page).getByRole('button', { name: 'Filters, 2 active' });
  await expect(badged).toBeVisible();
  await expect(badged.locator('.icon-btn-badge')).toHaveText('2');
  await expect(page.locator('.card')).toContainText('Water');

  // Closing with Escape and reloading keep the selected filters.
  await page.reload();
  await expect(badged).toBeVisible();
  await expect(page.locator('.card')).toContainText('Water');
  await badged.click();
  await expect(sheet.getByRole('group', { name: 'Topic' }).getByRole('button', { name: 'Food and drink', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet.getByRole('group', { name: 'Type' }).getByRole('button', { name: 'word', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // Reset applies immediately too, and closing keeps it.
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(page.locator('.card')).toContainText('Hello');
  await page.getByRole('button', { name: 'Close filters' }).click();
  await expect(open).toBeVisible();
  await page.reload();
  await expect(open).toBeVisible();
  await expect(page.locator('.card')).toContainText('Hello');
  // Clicking the backdrop also keeps the changes.
  await open.click();
  await sheet.getByRole('group', { name: 'Topic' }).getByRole('button', { name: 'Food and drink', exact: true }).click();
  await page.mouse.click(5, 5);
  await expect(sheet).toBeHidden();
  await page.reload();
  await expect(header(page).getByRole('button', { name: 'Filters, 1 active' })).toBeVisible();
});

test('on a phone every playback control is in the bottom bar at 390px and 360px', async ({ page }) => {
  await seed(page);
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    const bottom = page.locator('.bottom-bar');
    const box = (await bottom.boundingBox())!;
    expect(box.y + box.height).toBeCloseTo(844, 0);
    if (width === 390) await page.screenshot({ path: 'test-results/bottom-bar-390.png' });
    expect(box.height).toBeLessThan(110); // one row of controls
    // A browser tab has no status bar; Settings has Install (sayback#49).
    await expect(bottom.locator('[data-fas-status-bar]')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    for (const name of ['Previous', 'Play', 'Next', 'Replay', 'Stop']) {
      const b = bottom.getByRole('button', { name, exact: true });
      await expect(b).toBeVisible();
      expect((await b.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    }
    await expect(bottom.getByTestId('topbar-progress')).toBeVisible();
    await expect(header(page).getByRole('button', { name: 'Filters', exact: true })).toBeVisible();
    if (width === 390) await page.screenshot({ path: 'test-results/bottom-bar-390.png' });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const bottom = page.locator('.bottom-bar');
  await bottom.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(bottom.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await bottom.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.locator('.status')).toHaveText('Stopped');
  await expect(bottom.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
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
  const play = page.locator('.bottom-bar').getByRole('button', { name: 'Play', exact: true });
  await expect(play).toBeInViewport();
  await expect(header(page).getByRole('button', { name: 'Filters', exact: true })).toBeInViewport();
  // The last queue row is not hidden behind the bottom bar.
  await expect.poll(async () => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    return page.evaluate(() => window.scrollY + innerHeight >= document.documentElement.scrollHeight - 1);
  }).toBe(true);
  const last = (await page.locator('.practice > footer').boundingBox())!, bar = (await page.locator('.bottom-bar').boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual(bar.y);
});

test('Settings has no text buttons of its own: Clear history is an icon button', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fas:sayback:history', JSON.stringify([{ at: '2026-01-01T00:00:00.000Z', matched: 1, close: 0, missed: 0, practise: [] }])));
  await page.goto('/settings');
  const clear = page.getByRole('button', { name: 'Clear history' });
  await expect(clear).toHaveAttribute('title', 'Clear history');
  await expect(clear).toHaveText('');
});

test.describe('installed on a touch device', () => {
  test.use({ hasTouch: true, isMobile: true });
  test('the status bar never shows in landscape, and shows in portrait (sayback#46)', async ({ page }) => {
    // Pretend to be the installed app: the SDK shows its status bar only in standalone display mode.
    await page.addInitScript(() => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (q: string) => (q.includes('display-mode: standalone') ? { ...real(q), matches: true, media: q, addEventListener() {}, removeEventListener() {} } as MediaQueryList : real(q));
    });
    const bar = page.locator('[data-fas-status-bar]');
    for (const [width, height] of [[812, 375], [1024, 768]]) {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await expect(page.getByRole('button', { name: /^Filters/ })).toBeVisible();
      await expect(bar).toHaveCount(1);
      await expect(bar).toBeHidden();
    }
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(bar).toBeVisible();
  });
});

test('the top bar is 49px at every width and text size (sayback#47)', async ({ page }) => {
  for (const [width, height] of [[375, 812], [812, 375], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.getByRole('button', { name: /^Filters/ })).toBeVisible();
    expect((await header(page).boundingBox())!.height).toBe(49);
  }
});

// sayback#48: every text size step (SDK 0.20: 87.5% to 175% root font) leaves every element of the bar where and as big as it was.
test('nothing in the top bar changes size or place with the text size', async ({ page }) => {
  const boxes = () => page.evaluate(() => [...document.querySelectorAll('header, header *')].map((el) => { const r = el.getBoundingClientRect(); return [el.tagName, r.x, r.y, r.width, r.height].map((v) => typeof v === 'number' ? Math.round(v) : v).join(' '); }));
  for (const [width, height] of [[375, 812], [812, 375], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    // Wait for the queue and the controls to settle: the progress count's width moves what follows it.
    await expect(page.getByTestId('topbar-progress')).toHaveText(/^1\/\d+$/);
    await page.waitForLoadState('networkidle');
    await expect.poll(boxes).toEqual(await boxes());
    const normal = await boxes();
    for (const scale of ['87.5%', '112.5%', '137.5%', '175%']) {
      await page.evaluate((s) => { document.documentElement.style.fontSize = s; }, scale);
      expect(await boxes(), `${width}px at ${scale}`).toEqual(normal);
    }
  }
});

// sayback#49: the status bar is for the installed app only, and never thicker than 16px (plus nothing for the safe area,
// which a test browser does not have) at any text size.
test('no status bar in a browser tab', async ({ page }) => {
  for (const [width, height] of [[375, 812], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.getByRole('button', { name: /^Filters/ })).toBeVisible();
    await expect(page.locator('[data-fas-status-bar]')).toHaveCount(0);
  }
});

test('the installed status bar is 16px at every text size', async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q: string) => (q.includes('display-mode: standalone') ? { ...real(q), matches: true, media: q, addEventListener() {}, removeEventListener() {} } as MediaQueryList : real(q));
  });
  const bar = page.locator('[data-fas-status-bar]');
  for (const [width, height] of [[375, 812], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(bar).toHaveCount(1);
    for (const scale of ['', '175%']) {
      await page.evaluate((s) => { document.documentElement.style.fontSize = s; }, scale);
      expect((await bar.boundingBox())!.height, `${width}px at ${scale || 'default'}`).toBe(16);
    }
  }
});

// sayback#69: iOS zooms on focusing a field under 16px, and a page wider than the screen pans; both move the bars off screen.
test('fields are at least 16px and no page pans sideways at any text size', async ({ page }) => {
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 812 });
    for (const path of ['/settings', '/phrases']) {
      await page.goto(path);
      if (path === '/phrases') await page.getByRole('button', { name: 'Add phrase', exact: true }).first().click();
      await expect(page.locator('main select').first()).toBeVisible();
      for (const scale of ['87.5%', '100%', '175%']) {
        const { small, overflow } = await page.evaluate((s) => {
          document.documentElement.style.fontSize = s;
          const fields = [...document.querySelectorAll('select, textarea, input:not([type=range], [type=checkbox], [type=radio])')];
          return { small: fields.filter((f) => parseFloat(getComputedStyle(f).fontSize) < 16).length, overflow: document.documentElement.scrollWidth - innerWidth };
        }, scale);
        expect(small, `${path} ${width}px at ${scale}`).toBe(0);
        expect(overflow, `${path} ${width}px at ${scale}`).toBeLessThanOrEqual(0);
      }
    }
  }
});
