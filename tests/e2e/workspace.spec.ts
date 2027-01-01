import type { Page } from '@playwright/test';
import { expect, panel, reload, sidebar, test, visit, waitUntilSaved } from './fixtures';

const input = (page: Page) => page.getByRole('combobox', { name: 'Search' });
const result = (page: Page, name: string | RegExp) => page.getByRole('option', { name });

async function search(page: Page, text: string): Promise<void> {
  await page.keyboard.press('Control+k');
  await input(page).fill(text);
}

test.describe('search and commands', () => {
  test.beforeEach(({ page }) => visit(page, '/trash'));

  test('open concepts in the side panel, on top of the page', async ({ page }) => {
    await search(page, 'rate limiter');
    await expect(result(page, /^Rate limiter/)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(panel(page).getByLabel('Name')).toHaveText('Rate limiter');
    await search(page, 'many servers');
    await result(page, /^How do you limit requests/).click();
    await expect(panel(page).getByLabel('Name')).toHaveText(/^How do you limit requests/);
    await expect(page).toHaveURL(/\/trash\?peek=concept:/);
  });

  test('get every letter that is typed right after the keys, also the first time', async ({
    page,
  }) => {
    await page.goto('/concepts/cpt_bloom-filter');
    const editor = page.locator('.bn-editor');
    await editor.click();
    const text = await editor.textContent();
    await page.keyboard.press('Control+k');
    await page.keyboard.type('caching');
    await expect(input(page)).toHaveValue('caching');
    expect(await editor.textContent()).toBe(text);
  });

  test('open what was typed, also when Enter is faster than the list', async ({ page }) => {
    await visit(page, '/folders/fol_everything');
    await page.keyboard.press('Control+k');
    await expect(input(page)).toBeFocused();
    // Both in the same moment, as on a computer that is busy. Until then, the first of the list is the command "New concept".
    await input(page).evaluate((field: HTMLInputElement) => {
      const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
      set!.call(field, 'Raft');
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await expect(panel(page).getByLabel('Name')).toHaveText('Raft');
    await expect(input(page)).toHaveCount(0);
  });

  test('open folders as a page', async ({ page }) => {
    await search(page, 'interview');
    await page.getByRole('option', { name: 'Interview', exact: true }).click();
    await expect(page).toHaveURL('/tech/folders/fol_interview');
  });

  test('run commands, which are listed before anything is typed', async ({ page }) => {
    await page.keyboard.press('Control+k');
    await expect(result(page, 'New concept')).toBeVisible();
    await input(page).fill('light theme');
    await expect(result(page, 'Use light theme')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('are used with the arrow keys, beyond both ends of the list', async ({ page }) => {
    await search(page, 'cache');
    const results = page.getByRole('option');
    // The last ones, which arrive a moment later.
    await expect(page.getByText(/^On pages/)).toBeAttached();
    const selected = (position: 'first' | 'last' | number) =>
      expect(
        typeof position === 'number' ? results.nth(position) : results[position](),
      ).toHaveAttribute('aria-selected', 'true');
    await selected('first');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await selected(2);
    for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowUp');
    await selected('last');
    await page.keyboard.press('ArrowDown');
    await selected('first');
  });

  test('open a new tab with Ctrl+Enter and leave this one as it is', async ({ page, context }) => {
    await search(page, 'idempotency key');
    await expect(result(page, /^Idempotency key/)).toBeVisible();
    const opened = context.waitForEvent('page');
    await page.keyboard.press('Control+Enter');
    await expect(await opened).toHaveURL('/tech/concepts/cpt_idempotency-key');
    await expect(page).toHaveURL('/tech/trash');
  });

  test('say when nothing is found', async ({ page }) => {
    await search(page, 'zzzz');
    await expect(page.getByText('Nothing found for “zzzz”.')).toBeVisible();
    await expect(page.getByRole('option')).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(input(page)).toBeVisible();
  });
});

test('the side panel survives a reload and the back button', async ({ page }) => {
  await visit(page, '/folders/fol_interview');
  await search(page, 'rate limiter');
  await result(page, /^Rate limiter/).click();
  const title = panel(page).getByLabel('Name');
  await expect(title).toHaveText('Rate limiter');
  await reload(page);
  await expect(title).toHaveText('Rate limiter');
  await expect(page.getByRole('grid')).toBeVisible();

  await page.goBack();
  await expect(panel(page)).toHaveCount(0);
  await expect(page).toHaveURL('/tech/folders/fol_interview');
  await page.goForward();
  await expect(title).toHaveText('Rate limiter');
});

test('the question mark lists the shortcuts, and typing never triggers one', async ({ page }) => {
  await visit(page, '/folders/fol_everything');
  const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  const filter = page.getByLabel('Filter by name');
  await filter.click();
  await page.keyboard.type('gs?c');
  await expect(filter).toHaveValue('gs?c');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/fol_everything/);

  await filter.blur();
  await page.keyboard.press('Shift+?');
  for (const area of ['General', 'Go to', 'Tables', 'Knowledge graph', 'Practice']) {
    await expect(help.getByRole('heading', { name: area, exact: true })).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await page.keyboard.press('g');
  await page.keyboard.press('s');
  await expect(page).toHaveURL(/\/settings/);
});

test('the sidebar is collapsed to its icons, which is remembered', async ({ page }) => {
  await visit(page, '/folders/fol_everything');
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect(sidebar(page).getByText('Everything')).toHaveCount(0);
  await waitUntilSaved(page);
  await expect(sidebar(page).getByRole('status')).toHaveText('Saved');
  await sidebar(page).getByRole('link', { name: 'Trash' }).click();
  await expect(page).toHaveURL(/\/trash/);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await page.keyboard.press('Control+\\');
  await expect(sidebar(page).getByText('Everything')).toBeVisible();
});

test('the settings say which version is running', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('navigation', { name: 'Settings' })).toContainText(
    /Version [0-9a-f]{7,}.*Built \w+ \d+, \d{4}/s,
  );
});
