import type { Page } from '@playwright/test';
import { expect, test, visit } from './fixtures';

const field = (page: Page) => page.getByRole('combobox', { name: 'Search' });
const options = (page: Page) => page.getByRole('listbox', { name: 'Results' }).getByRole('option');
const option = (page: Page, name: string | RegExp) =>
  page.getByRole('listbox', { name: 'Results' }).getByRole('option', { name });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const inTexts = (page: Page) => page.getByText(/^On pages/);
/** The popover with what can be chosen. */
const picker = (page: Page, name: string) =>
  page.getByRole('dialog').filter({ has: page.getByRole('combobox', { name }) });

async function search(page: Page, words = ''): Promise<void> {
  await page.keyboard.press('Control+k');
  await field(page).pressSequentially(words);
}

async function choose(page: Page, kind: 'Topic', name: string): Promise<void> {
  await button(page, `Filter by ${kind.toLowerCase()}`).click();
  await page.keyboard.type(name);
  await picker(page, `${kind}s`)
    .getByRole('option', { name: new RegExp(`^${name}`) })
    .click();
  await page.keyboard.press('Escape');
  await expect(field(page)).toBeFocused();
}

test.describe('the filters of Ctrl+K', () => {
  test('leave only what fits, in titles and in texts, with the keyboard alone', async ({
    page,
    server,
  }) => {
    const write = (title: string, topicIds: string[]) =>
      server.request('POST', '/concepts', {
        title,
        topicIds,
        document: { markdown: 'A waitingroom in front of the seats.' },
      });
    await write('Queue of buyers', ['top_caching']);
    await write('Line at the door', ['top_kafka']);
    await write('Waitingroom', []);
    await visit(page, '/trash');
    await search(page, 'waitingroom');
    await expect(options(page)).toHaveCount(3);

    // From the words to the first button, and back.
    await page.keyboard.press('Tab');
    await expect(button(page, 'Filter by topic')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(picker(page, 'Topics')).toBeVisible();
    await page.keyboard.type('caching');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(field(page)).toBeFocused();
    await expect(options(page)).toHaveText([/^Queue of buyers/]);
    await expect(inTexts(page)).toBeVisible();

    await button(page, 'Names only').click();
    await expect(
      page.getByText('Nothing found for “waitingroom” with these filters.'),
    ).toBeVisible();
    await page.keyboard.press('Control+Shift+Backspace');
    await expect(options(page)).toHaveCount(3);
    await expect(field(page)).toHaveValue('waitingroom');

    // They are forgotten with the search.
    await choose(page, 'Topic', 'Caching');
    await page.keyboard.press('Escape');
    await expect(field(page)).toHaveCount(0);
    await search(page);
    await expect(button(page, 'Filter by topic')).toBeVisible();
    await expect(option(page, 'New concept')).toBeVisible();
  });
});
