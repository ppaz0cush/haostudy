import type { Page } from '@playwright/test';
import { expect, reload, sidebar, test, visit } from './fixtures';
import { drawBoard } from './stored';

const field = (page: Page) => page.getByRole('combobox', { name: 'Search' });
const options = (page: Page) => page.getByRole('listbox', { name: 'Results' }).getByRole('option');
const option = (page: Page, name: string | RegExp) =>
  page.getByRole('listbox', { name: 'Results' }).getByRole('option', { name });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const filters = (page: Page) => page.getByRole('toolbar', { name: 'Filters' });
const inTexts = (page: Page) => page.getByText(/^In texts/);
/** The popover with what can be chosen. */
const picker = (page: Page, name: string) =>
  page.getByRole('dialog').filter({ has: page.getByRole('combobox', { name }) });

async function search(page: Page, words = ''): Promise<void> {
  await page.keyboard.press('Control+k');
  await field(page).pressSequentially(words);
}

/** Waits until the shortcuts work. */
async function startAgain(page: Page): Promise<void> {
  await reload(page);
  await expect(sidebar(page)).toBeVisible();
}

async function choose(page: Page, kind: 'Board' | 'Topic' | 'Page', name: string): Promise<void> {
  await button(page, `Filter by ${kind.toLowerCase()}`).click();
  await page.keyboard.type(name);
  await picker(page, `${kind}s`).getByRole('option', { name, exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(field(page)).toBeFocused();
}

async function saveAs(page: Page, name: string): Promise<void> {
  await button(page, 'Save as template…').click();
  await page.getByLabel('Template name').fill(name);
  await page.keyboard.press('Enter');
  await expect(button(page, name)).toHaveAttribute('aria-pressed', 'true');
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
    await write('Queue of buyers', ['top_redis']);
    await write('Line at the door', ['top_kafka']);
    await write('Waitingroom', []);
    await visit(page, '/boards');
    await search(page, 'waitingroom');
    await expect(options(page)).toHaveCount(3);

    // From the words to the third button, and back.
    for (let step = 0; step < 3; step++) await page.keyboard.press('Tab');
    await expect(button(page, 'Filter by topic')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(picker(page, 'Topics')).toBeVisible();
    await page.keyboard.type('redis');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(field(page)).toBeFocused();
    await expect(options(page)).toHaveText([/^Queue of buyers/]);
    await expect(inTexts(page)).toBeVisible();

    await button(page, 'Titles only').click();
    await expect(
      page.getByText('Nothing found for “waitingroom” with these filters.'),
    ).toBeVisible();
    await page.keyboard.press('Control+Shift+Backspace');
    await expect(options(page)).toHaveCount(3);
    await expect(field(page)).toHaveValue('waitingroom');

    // They are forgotten with the search.
    await choose(page, 'Topic', 'Redis');
    await page.keyboard.press('Escape');
    await expect(field(page)).toHaveCount(0);
    await search(page);
    await expect(button(page, 'Filter by topic')).toBeVisible();
    await expect(option(page, 'New concept')).toBeVisible();
  });

  test('list what is on a board without any words, and open the first one', async ({ page }) => {
    await visit(page, '/knowledge');
    await search(page);
    await choose(page, 'Board', 'Redis Overview');
    await expect(page.getByText(/^\d+ results in all$/)).toBeVisible();
    await expect(option(page, 'New concept')).toHaveCount(0);
    await field(page).pressSequentially('redis overview');
    await expect(options(page).first()).toHaveText('Redis Overview');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/main/boards/brd_redis-overview');
  });

  test.describe('without a connection', () => {
    test.use({ allowErrors: /ERR_INTERNET_DISCONNECTED/ });

    test('say that nobody knows what is on a drawing, and find it later', async ({
      page,
      server,
      context,
    }) => {
      const link = '/concepts/cpt_redis';
      await drawBoard(server, { id: 'brd_flow', name: 'Dòng tiền' }, [
        { id: 'shape', words: 'Cache', link },
      ]);
      await visit(page, '/knowledge');
      await context.setOffline(true);
      await search(page);
      await choose(page, 'Board', 'Dòng tiền');
      const line = page.getByRole('status').filter({ hasText: 'could not be loaded' });
      await expect(line).toContainText('What is on “Dòng tiền” could not be loaded');
      await expect(page.getByText(/^Nothing/)).toHaveCount(0);

      await context.setOffline(false);
      await line.getByRole('button', { name: 'Try again' }).click();
      await expect(options(page)).toHaveText([/^Redis/, 'Dòng tiền']);
      await expect(line).toHaveCount(0);
    });
  });
});

test.describe('the templates of Ctrl+K', () => {
  test('are saved under a name, and the search can begin with one', async ({ page, browser }) => {
    await visit(page, '/knowledge');
    await search(page);
    await choose(page, 'Topic', 'Redis');
    await saveAs(page, 'Ôn tập 🚀');
    await button(page, 'Ôn tập 🚀').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Begin with this' }).click();
    await page.keyboard.press('Escape');
    await startAgain(page);

    await search(page, 'sett');
    await expect(button(page, 'Topic: Redis')).toBeVisible();
    // Whoever begins with it every time still needs the commands.
    await expect(option(page, 'Open settings')).toBeVisible();
    await button(page, 'Ôn tập 🚀').click();
    await expect(button(page, 'Filter by topic')).toBeVisible();

    // The same account on another computer.
    const cookies = await page.context().cookies();
    const other = await browser.newContext({ storageState: { cookies, origins: [] } });
    const elsewhere = await other.newPage();
    await elsewhere.goto(page.url());
    await expect(elsewhere.getByRole('grid', { name: 'Concepts' })).toBeVisible();
    await search(elsewhere);
    await expect(button(elsewhere, 'Ôn tập 🚀')).toHaveAttribute('aria-pressed', 'true');
    await other.close();
  });

  test('are renamed, moved and deleted in the settings, and come back', async ({ page }) => {
    await visit(page, '/knowledge');
    await search(page);
    await button(page, 'Titles only').click();
    await saveAs(page, 'Names');
    await choose(page, 'Topic', 'Redis');
    await saveAs(page, 'Names about Redis');
    await page.keyboard.press('Escape');

    await visit(page, '/settings/search');
    const list = page.getByRole('region', { name: 'Search templates' }).getByRole('listitem');
    await expect(list).toHaveText([/^NamesTitles only/, /^Names about RedisTopic: Redis · Titles/]);
    const act = async (name: string, action: string) => {
      await button(page, `Actions for ${name}`).click();
      await page.getByRole('menuitem', { name: action }).click();
    };
    await act('Names about Redis', 'Move up');
    await act('Names', 'Rename');
    await page.getByLabel('Template name').fill('Only names');
    await page.keyboard.press('Enter');
    await expect(list).toHaveText([/^Names about Redis/, /^Only names/]);
    await act('Names about Redis', 'Delete template');
    await expect(list).toHaveText([/^Only names/]);
    await button(page, 'Undo').click();
    await expect(list).toHaveText([/^Names about Redis/, /^Only names/]);
    await reload(page);
    await expect(list).toHaveText([/^Names about Redis/, /^Only names/]);
  });

  test('belong to one workspace, and Draft has no questions to look for', async ({ page }) => {
    await visit(page, '/knowledge');
    await search(page);
    await choose(page, 'Topic', 'Redis');
    await saveAs(page, 'In Main');
    await visit(page, '/draft/knowledge');
    await search(page);
    await expect(button(page, 'In Main')).toHaveCount(0);
    await button(page, 'Filter by type').click();
    await expect(page.getByRole('checkbox', { name: 'Boards' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Questions' })).toHaveCount(0);
    await page.getByRole('checkbox', { name: 'Boards' }).click();
    await page.keyboard.press('Escape');
    await saveAs(page, 'In Draft');
    await startAgain(page);
    await search(page);
    await expect(button(page, 'In Draft')).toBeVisible();
    await expect(button(page, 'In Main')).toHaveCount(0);
  });

  test('are the same in two tabs', async ({ page, context }) => {
    await visit(page, '/knowledge');
    const other = await context.newPage();
    await visit(other, '/boards');
    await search(other);
    await search(page);
    await button(page, 'Titles only').click();
    await saveAs(page, 'Names');
    // Coming back to the other one is enough, also while its search is open.
    await expect(async () => {
      await other.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expect(button(other, 'Names')).toBeVisible({ timeout: 500 });
    }).toPass();
    await button(other, 'Names').click();
    await expect(button(other, 'Titles only')).toHaveAttribute('aria-pressed', 'true');
    await expect(filters(other)).toContainText('Clear filters');
  });
});
