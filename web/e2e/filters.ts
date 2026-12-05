import type { Page } from '@playwright/test';

/** Stop lives in the "More controls" menu on a phone and inline on a wide screen. */
export async function stopSession(page: Page) {
  const stop = page.getByRole('button', { name: 'Stop', exact: true });
  if (!(await stop.isVisible())) await page.getByRole('button', { name: 'More controls' }).click();
  await stop.click();
}

/** Opens the filter sheet, picks the given values and closes it. Changes apply immediately. Each `type` and `audio` chip is toggled. */
export async function applyFilters(page: Page, f: { topic?: string; difficulty?: string; type?: string | string[]; conversation?: string; audio?: string[] }) {
  await page.getByRole('button', { name: /^Filters/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Filters' });
  for (const [group, value] of [['Topic', f.topic], ['Difficulty', f.difficulty], ...[f.type ?? []].flat().map((t) => ['Type', t] as const), ['Conversation', f.conversation]] as const) {
    if (value) await sheet.getByRole('group', { name: group }).getByRole('button', { name: value, exact: true }).click();
  }
  for (const value of f.audio ?? []) await sheet.getByRole('group', { name: 'Audio' }).getByRole('button', { name: value, exact: true }).click();
  await sheet.getByRole('button', { name: 'Close filters' }).click();
}
