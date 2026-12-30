import type { Page } from '@playwright/test';
import { expect, reload, sidebar, test, visit, waitUntilSaved } from './fixtures';

const panel = (page: Page, name: 'Concept' | 'Question') =>
  page.getByRole('complementary', { name });
const input = (page: Page) => page.getByRole('combobox', { name: 'Search' });
const result = (page: Page, name: string | RegExp) => page.getByRole('option', { name });

async function search(page: Page, text: string): Promise<void> {
  await page.keyboard.press('Control+k');
  await input(page).fill(text);
}

test.describe('search and commands', () => {
  test.beforeEach(({ page }) => visit(page, '/revision'));

  test('open concepts and questions in the side panel, on top of the page', async ({ page }) => {
    await search(page, 'rate limiting');
    await expect(result(page, 'Rate Limiting System Design')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('Enter');
    await expect(panel(page, 'Concept').getByLabel('Title')).toHaveValue('Rate Limiting');

    await search(page, 'which node stores');
    await result(page, /How does Redis Cluster decide/).click();
    await expect(panel(page, 'Question')).toContainText('How does Redis Cluster decide');
    await expect(page).toHaveURL(/\/revision\?peek=question:/);
  });

  test('get every letter that is typed right after the keys, also the first time', async ({
    page,
  }) => {
    await page.goto('/concepts/cpt_redis-streams');
    const editor = page.locator('.bn-editor');
    await editor.click();
    const text = await editor.textContent();
    await page.keyboard.press('Control+k');
    await page.keyboard.type('caching');
    await expect(input(page)).toHaveValue('caching');
    expect(await editor.textContent()).toBe(text);
  });

  test('open what was typed, also when Enter is faster than the list', async ({ page }) => {
    await visit(page, '/knowledge');
    await page.keyboard.press('Control+k');
    await expect(input(page)).toBeFocused();
    // Both in the same moment, as on a computer that is busy. Until then, the first of the list is the command "New concept".
    await input(page).evaluate((field: HTMLInputElement) => {
      const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
      set!.call(field, 'Redis Functions');
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await expect(panel(page, 'Concept').getByLabel('Title')).toHaveValue('Redis Functions');
    await expect(input(page)).toHaveCount(0);
    await expect(page.getByPlaceholder('New concept')).toHaveCount(0);
  });

  test('open boards and topics as a page', async ({ page }) => {
    await search(page, 'redis overview');
    await result(page, 'Redis Overview').click();
    await expect(page).toHaveURL('/main/boards/brd_redis-overview');

    await search(page, 'kafka');
    await page.getByRole('option', { name: 'Kafka', exact: true }).click();
    await expect(page).toHaveURL(/\/topics\/top_kafka/);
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
    await search(page, 'redis');
    const results = page.getByRole('option');
    // The last ones, which arrive a moment later.
    await expect(page.getByText(/^In texts/)).toBeAttached();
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
    await search(page, 'redis cluster');
    await expect(result(page, 'Redis Cluster Redis')).toBeVisible();
    const opened = context.waitForEvent('page');
    await page.keyboard.press('Control+Enter');
    await expect(await opened).toHaveURL('/main/concepts/cpt_redis-cluster');
    await expect(page).toHaveURL('/main/revision');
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
  await visit(page, '/boards/brd_redis-overview');
  await search(page, 'rate limiting');
  await result(page, 'Rate Limiting System Design').click();
  const title = panel(page, 'Concept').getByLabel('Title');
  await expect(title).toHaveValue('Rate Limiting');

  await reload(page);
  await expect(title).toHaveValue('Rate Limiting');
  await expect(page.locator('.react-flow__node').first()).toBeVisible();

  await page.goBack();
  await expect(panel(page, 'Concept')).toHaveCount(0);
  await expect(page).toHaveURL('/main/boards/brd_redis-overview');
  await page.goForward();
  await expect(title).toHaveValue('Rate Limiting');
});

test('the question mark lists the shortcuts, and typing never triggers one', async ({ page }) => {
  await visit(page, '/questions');
  const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  const filter = page.getByLabel('Filter questions');
  await filter.click();
  await page.keyboard.type('gb?c');
  await expect(filter).toHaveValue('gb?c');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/questions/);

  await filter.blur();
  await page.keyboard.press('Shift+?');
  for (const area of ['General', 'Go to', 'Tables', 'Boards', 'Practice']) {
    await expect(help.getByRole('heading', { name: area, exact: true })).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await page.keyboard.press('g');
  await page.keyboard.press('b');
  await expect(page).toHaveURL(/\/boards/);
});

test('the sidebar is collapsed to its icons, which is remembered', async ({ page }) => {
  await visit(page, '/knowledge');
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect(sidebar(page).getByText('Knowledge')).toHaveCount(0);
  await waitUntilSaved(page);
  await expect(sidebar(page).getByRole('status')).toHaveText('Saved');
  await sidebar(page).getByRole('link', { name: 'Boards' }).click();
  await expect(page).toHaveURL(/\/boards/);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await page.keyboard.press('Control+\\');
  await expect(sidebar(page).getByText('Knowledge')).toBeVisible();
});

test('the settings say which version is running', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('navigation', { name: 'Settings' })).toContainText(
    /Version [0-9a-f]{7,}.*Built \w+ \d+, \d{4}/s,
  );
});
