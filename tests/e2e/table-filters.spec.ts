import type { Page } from '@playwright/test';
import { expect, test, visit, waitUntilSaved } from './fixtures';

/** The buttons above a table. What a filter means is tested in the domain and on the server. */
const EVERYTHING = '/tech/folders/fol_everything';
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const question = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
const choice = (page: Page, name: string) =>
  page.getByRole('dialog').getByRole('checkbox', { name, exact: true });
const rows = (page: Page) => page.getByRole('grid').getByRole('row');

test('every field with choices can be asked the same, where it makes sense', async ({ page }) => {
  await visit(page, EVERYTHING);
  const four = ['Is', 'Is not', 'Is empty', 'Is not empty'];
  for (const [field, questions] of [
    ['topic', four],
    ['type', four],
    // They always have a value.
    ['status', four.slice(0, 2)],
    ['priority', four.slice(0, 2)],
    ['last result', four.slice(0, 2)],
  ] as const) {
    await button(page, `Filter by ${field}`).click();
    await expect(page.getByRole('dialog').getByRole('radio'), field).toHaveText([...questions]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});

test('“is not” and “is empty” are stored like every other filter, and undo takes them back', async ({
  page,
}) => {
  await visit(page, EVERYTHING);
  await expect(rows(page).filter({ hasText: 'Learning' })).not.toHaveCount(0);

  await button(page, 'Filter by status').click();
  await question(page, 'Is not').click();
  // It says nothing yet, so nothing is hidden.
  await expect(button(page, 'Filter by status')).toBeVisible();
  await choice(page, 'Learning').click();
  await expect(button(page, 'Status: not Learning')).toBeVisible();
  await expect(rows(page).filter({ hasText: 'Learning' })).toHaveCount(0);
  await expect(rows(page)).not.toHaveCount(1);
  await page.keyboard.press('Escape');
  await waitUntilSaved(page);
  await page.reload();
  await expect(button(page, 'Status: not Learning')).toBeVisible();
  await expect(rows(page).filter({ hasText: 'Learning' })).toHaveCount(0);

  // From one question to another, what is chosen stays.
  await button(page, 'Status: not Learning').click();
  await expect(question(page, 'Is not')).toBeChecked();
  await question(page, 'Is').click();
  await expect(button(page, 'Status: Learning')).toBeVisible();
  await page.keyboard.press('Escape');
  await button(page, 'Clear status filter').click();

  await button(page, 'Filter by type').click();
  await question(page, 'Is empty').click();
  await expect(button(page, 'Type: is empty')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await expect(button(page, 'Filter by type')).toBeVisible();
});

test('a name that nobody has is cleared alone, and the rest of the filter stays', async ({
  page,
}) => {
  await visit(page, EVERYTHING);
  await button(page, 'Filter by type').click();
  await choice(page, 'question').click();
  await page.keyboard.press('Escape');
  await page.getByLabel('Filter by name').fill('nobody has this');
  await button(page, 'Clear name').click();
  await expect(page.getByLabel('Filter by name')).toHaveValue('');
  await expect(button(page, 'Type: question')).toBeVisible();
  await expect(rows(page)).not.toHaveCount(1);
});

test('a field “Page” of his own is not confused with whether there is a page', async ({
  page,
  server,
}) => {
  await server.request('POST', '/fields', { name: 'Page', holds: 'text' });
  await visit(page, EVERYTHING);
  await button(page, 'Filter by another field').click();
  await expect(page.getByRole('menuitem', { name: 'Page', exact: true })).toHaveCount(1);
  await page.getByRole('menuitem', { name: 'Has a page' }).click();
  await question(page, 'No').click();
  await expect(button(page, 'Has a page: no')).toBeVisible();
});

test('a filter that an AI or a program has set is never hidden', async ({ page, server }) => {
  await visit(page, EVERYTHING);
  const { items } = await server.request<{ items: { id: string }[] }>(
    'GET',
    '/table-views?folderId=fol_everything',
  );
  const where = [{ field: 'priority', operator: 'none', value: ['low'] }];
  await server.request('PATCH', `/table-views/${items[0]!.id}`, { where });
  await page.reload();
  await expect(button(page, 'Priority: not Low')).toBeVisible();

  // Nothing stays chosen in an open list that does not filter any more.
  await button(page, 'Priority: not Low').click();
  await choice(page, 'Medium').click();
  await expect(button(page, 'Priority: not Low, Medium')).toBeVisible();
  await waitUntilSaved(page);
  await server.request('PATCH', `/table-views/${items[0]!.id}`, { where: [] });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(choice(page, 'Low')).not.toBeChecked();
  await expect(choice(page, 'Medium')).not.toBeChecked();
  await page.keyboard.press('Escape');
  await expect(button(page, 'Filter by priority')).toBeVisible();
});
