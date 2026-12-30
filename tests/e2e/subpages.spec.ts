import type { Page } from '@playwright/test';
import { expect, reload, sidebar, test, visit, waitUntilSaved } from './fixtures';

const link = (page: Page, name: string) => sidebar(page).getByRole('link', { name, exact: true });
const nameField = (page: Page) =>
  page.getByRole('form').or(page.locator('form')).getByLabel('Page name');
const grid = (page: Page) => page.getByRole('grid', { name: 'Concepts' });
const row = (page: Page, name: string | RegExp) => grid(page).getByRole('row', { name });

async function addPage(page: Page, name: string, parent = 'Knowledge'): Promise<void> {
  if (parent !== 'Knowledge') await link(page, parent).hover();
  await sidebar(page)
    .getByRole('button', { name: `New page in ${parent}`, exact: true })
    .click();
  await nameField(page).fill(name);
  await page.keyboard.press('Enter');
  await expect(link(page, name)).toHaveAttribute('aria-current', 'page');
}

async function goToKnowledge(page: Page): Promise<void> {
  await link(page, 'Knowledge').click();
  await expect(page).toHaveURL(/\/knowledge$/);
  await expect(page.getByRole('navigation', { name: 'Where this page is' })).toHaveCount(0);
}

/** Creates a concept, or chooses one with this name. */
async function addConcept(page: Page, name: string): Promise<void> {
  await page.keyboard.press('c');
  await page.getByRole('combobox', { name: /^New or existing concept for/ }).fill(name);
  await page.keyboard.press('Enter');
}

test.beforeEach(({ page }) => visit(page, '/knowledge'));

test('the sidebar has four pages, and no lists of topics and boards', async ({ page }) => {
  await expect(sidebar(page).getByRole('link')).toHaveText([
    // Both workspaces, and Render beside them.
    'Main',
    'Draft',
    'Render',
    'Knowledge',
    'Questions',
    'Boards',
    'Revision',
    // The icons at the bottom: AI activity, trash, settings.
    '',
    '',
    '',
  ]);
});

test('pages in Knowledge are created in each other, and are still there after a reload', async ({
  page,
}) => {
  await addPage(page, 'Java');
  await addPage(page, 'Đa luồng 🔒', 'Java');
  await expect(page).toHaveTitle(/Đa luồng 🔒/);
  await addPage(page, 'Redis');
  // There are two levels.
  await expect(sidebar(page).getByRole('button', { name: 'New page in Đa luồng 🔒' })).toHaveCount(
    0,
  );

  await reload(page);
  await expect(link(page, 'Redis')).toHaveAttribute('aria-current', 'page');
  await link(page, 'Đa luồng 🔒').click();
  const where = page.getByRole('navigation', { name: 'Where this page is' });
  await expect(where.getByRole('link')).toHaveText(['Knowledge', 'Java']);
  await where.getByRole('link', { name: 'Java' }).click();
  await expect(link(page, 'Java')).toHaveAttribute('aria-current', 'page');
});

test('a page has what was put on it by hand, and Knowledge has everything', async ({ page }) => {
  await addPage(page, 'Java');
  await expect(page.getByText('Nothing is on this page yet')).toBeVisible();
  await addPage(page, 'Collections', 'Java');
  await addConcept(page, 'My ring buffer');
  await expect(page.getByRole('button', { name: 'Pages', exact: true })).toHaveText('Collections');
  await page.keyboard.press('Escape');
  await addConcept(page, 'Bytecode');
  await expect(page.getByText('Added “Bytecode” to “Collections”')).toBeVisible();
  await expect(row(page, /Bytecode/)).toBeVisible();
  await expect(row(page, /My ring buffer/)).toBeVisible();

  await link(page, 'Java').click();
  await expect(page.getByText('Nothing is on this page yet')).toBeVisible();
  await goToKnowledge(page);
  await page.getByLabel('Filter concepts').fill('ring buffer');
  await expect(row(page, /My ring buffer/)).toContainText('Collections');
});

test('the key works before there is any page, and the tables look as they did until then', async ({
  page,
}) => {
  const column = grid(page).getByRole('columnheader', { name: 'Pages' });
  await expect(row(page, /ACID Properties/)).toBeVisible();
  await expect(column).toHaveCount(0);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('a');
  await page.getByRole('combobox', { name: 'Pages' }).fill('To read');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(column).toBeVisible();
  await expect(grid(page).getByRole('row').nth(1)).toContainText('To read');
});

test('concepts are put on pages from the table, one with a key and several at once', async ({
  page,
}) => {
  await addPage(page, 'Java');
  await goToKnowledge(page);
  await page.getByLabel('Filter concepts').fill('bytecode');
  await expect(grid(page)).toHaveAttribute('aria-rowcount', '4');
  await expect(grid(page).getByRole('row').nth(1)).toContainText('Bytecode');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('a');
  await page.getByRole('combobox', { name: 'Pages' }).fill('java');
  await page.keyboard.press('Enter');
  // A new one can be created on the way, and the concept is on both.
  await page.getByRole('combobox', { name: 'Pages' }).fill('To read');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(row(page, /Bytecode/)).toContainText('Java');
  await expect(row(page, /Bytecode/)).toContainText('To read');

  await page.getByLabel('Filter concepts').fill('garbage collection');
  await page.getByRole('checkbox', { name: /select all/i }).check();
  await page.getByRole('button', { name: 'Add to page' }).click();
  await page.getByRole('option', { name: 'Java' }).click();
  await page.keyboard.press('Escape');
  await link(page, 'Java').click();
  await expect(row(page, /Bytecode/)).toBeVisible();
  await expect(row(page, /^.*Garbage Collection/).first()).toBeVisible();
});

test('removing from a page keeps the concept, and can be undone', async ({ page }) => {
  await addPage(page, 'Java');
  await addConcept(page, 'Bytecode');
  await page.keyboard.press('Escape');
  await row(page, /Bytecode/).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Remove from “Java”' }).click();
  await expect(page.getByText('Nothing is on this page yet')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect(row(page, /Bytecode/)).toBeVisible();
});

test('every page has its own views and remembers its own filters', async ({ page }) => {
  const tabs = page.getByRole('tablist', { name: 'Views' }).getByRole('tab');
  const before = await tabs.allTextContents();
  await addPage(page, 'Java');
  await expect(tabs).toHaveText(['All']);
  await page.getByLabel('Filter concepts').fill('heap');
  await page.getByRole('button', { name: 'Save current filters as a new view' }).click();
  await page.getByLabel('View name').fill('About the heap');
  await page.keyboard.press('Enter');
  await expect(tabs).toHaveText(['All', 'About the heap']);
  await addPage(page, 'Redis');
  await expect(tabs).toHaveText(['All']);
  await expect(page.getByLabel('Filter concepts')).toHaveValue('');
  await goToKnowledge(page);
  await expect(tabs).toHaveText(before);

  await link(page, 'Java').click();
  await reload(page);
  await expect(tabs).toHaveText(['All', 'About the heap']);
  await expect(page.getByLabel('Filter concepts')).toHaveValue('heap');
});

test('a page is renamed where it is shown, moved, and found with Ctrl+K', async ({ page }) => {
  await addPage(page, 'Java');
  await addPage(page, 'Memory');
  await page.getByRole('textbox', { name: 'Page name' }).fill('Memory model');
  await page.keyboard.press('Enter');
  await link(page, 'Memory model').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move to' }).click();
  await page.getByRole('menuitem', { name: 'Java', exact: true }).click();
  await link(page, 'Java').click();
  await sidebar(page).getByRole('button', { name: 'Pages in Java' }).click();
  await expect(link(page, 'Memory model')).toHaveCount(0);

  await page.keyboard.press('Control+k');
  await page.keyboard.type('memory model');
  await page.getByRole('option', { name: /Memory model.*Knowledge \/ Java/ }).click();
  await expect(page.getByRole('textbox', { name: 'Page name' })).toHaveValue('Memory model');
  await expect(link(page, 'Memory model')).toHaveAttribute('aria-current', 'page');
  // Whoever folds it still sees where he is.
  await sidebar(page).getByRole('button', { name: 'Pages in Java' }).click();
  await expect(link(page, 'Java')).toHaveAttribute('aria-current', 'page');
});

test('a deleted page comes back from the message and from the trash, with all that was on it', async ({
  page,
}) => {
  await addPage(page, 'Java');
  await addPage(page, 'Collections', 'Java');
  await addConcept(page, 'Bytecode');
  await page.keyboard.press('Escape');
  const remove = async () => {
    await link(page, 'Java').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Delete page' }).click();
    await expect(link(page, 'Java')).toHaveCount(0);
  };
  await remove();
  await expect(page.getByText('This page no longer exists')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect(row(page, /Bytecode/)).toBeVisible();

  await remove();
  await waitUntilSaved(page);
  await page.goto('/trash');
  const entry = page.getByRole('listitem').filter({ hasText: 'Java' });
  await expect(entry).toContainText('2 pages, for 1 concept');
  await entry.getByRole('button', { name: 'Restore' }).click();
  await link(page, 'Java').click();
  const toggle = sidebar(page).getByRole('button', { name: 'Pages in Java' });
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  await link(page, 'Collections').click();
  await expect(row(page, /Bytecode/)).toBeVisible();
});

test('nothing is created without a name, or after Escape', async ({ page }) => {
  const add = sidebar(page).getByRole('button', { name: 'New page in Knowledge' });
  await add.click();
  await nameField(page).fill('   ');
  await page.keyboard.press('Enter');
  await add.click();
  await nameField(page).fill('Half a na');
  await page.keyboard.press('Escape');
  await expect(sidebar(page).getByRole('list')).toHaveCount(0);
  await expect(page).toHaveURL(/\/knowledge$/);
});

test('with many pages, the sidebar shows the one that is open', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 500 });
  for (let index = 1; index <= 14; index++) await addPage(page, `Page ${index}`);
  await expect(link(page, 'Page 14')).toBeInViewport();
  await reload(page);
  await expect(link(page, 'Page 14')).toBeInViewport();
});

test('questions have pages of their own, and those on one can be practiced', async ({ page }) => {
  await addPage(page, 'Java');
  await link(page, 'Questions').click();
  await expect(page).toHaveURL(/\/questions$/);
  await addPage(page, 'Company A', 'Questions');
  await addPage(page, 'Design round', 'Company A');
  await page.keyboard.press('q');
  await page.getByPlaceholder('New interview question for Design round').fill('Design a feed?');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Pages', exact: true })).toHaveText('Design round');
  await page.keyboard.press('Escape');
  await reload(page);
  const questions = page.getByRole('grid', { name: 'Questions' });
  await expect(questions.getByRole('row')).toHaveCount(2);

  // From the list of all questions, with the key and for several at once.
  await link(page, 'Questions').click();
  await expect(page).toHaveURL(/\/questions$/);
  await page.getByLabel('Filter questions').fill('cache stampede');
  await expect(questions).not.toHaveAttribute('aria-rowcount', /\d{3,}/);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('a');
  await expect(page.getByRole('option')).toHaveText([/Company A/, /Design round.*in Company A/]);
  await page
    .getByRole('option', { name: /Company A/ })
    .first()
    .click();
  await page.keyboard.press('Escape');
  await link(page, 'Company A').click();
  await expect(questions.getByRole('row')).toHaveCount(2);
  await page.getByRole('button', { name: 'Practice these' }).click();
  await expect(page).toHaveURL(/practice/);
  await expect(page.getByRole('heading', { name: 'Company A' })).toBeVisible();
});

test('boards have pages of their own, and a new one is on the page where it was made', async ({
  page,
}) => {
  await link(page, 'Boards').click();
  await expect(page).toHaveURL(/\/boards$/);
  await addPage(page, 'Architecture', 'Boards');
  await page.getByRole('button', { name: 'New board' }).first().click();
  await page.getByLabel('Board name').fill('Khoá phân tán');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/boards\/brd_/);
  await expect(link(page, 'Boards')).toHaveAttribute('aria-current', 'page');
  // Its own menu takes it off, and Ctrl+Z on the board brings it back.
  const tag = page.locator('header').getByRole('link', { name: 'Architecture' });
  await expect(tag).toBeVisible();
  await page.getByRole('button', { name: 'Board actions' }).click();
  await page.getByRole('menuitem', { name: 'Pages…' }).click();
  await page.getByRole('option', { name: 'Architecture' }).click();
  await page.keyboard.press('Escape');
  await expect(tag).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await tag.click();

  const boards = page.getByRole('grid', { name: 'Boards' });
  await expect(boards.getByRole('row')).toHaveCount(2);
  await boards.getByRole('row', { name: /Khoá/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Remove from “Architecture”' }).click();
  await expect(page.getByText('Nothing is on this page yet')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect(boards.getByRole('row')).toHaveCount(2);
});

test('pages with the same name in different places have nothing to do with each other', async ({
  page,
}) => {
  await addPage(page, 'Java');
  await sidebar(page).getByRole('button', { name: 'New page in Questions' }).click();
  await nameField(page).fill('Java');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/questions\/pages\/sub_/);
  const inQuestions = sidebar(page).getByRole('list', { name: 'Pages in Questions' });
  const inKnowledge = sidebar(page).getByRole('list', { name: 'Pages in Knowledge' });
  await expect(inQuestions.getByRole('link')).toHaveAttribute('aria-current', 'page');
  await expect(inKnowledge.getByRole('link')).not.toHaveAttribute('aria-current', 'page');
  await inKnowledge.getByRole('link').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete page' }).click();
  await expect(inKnowledge).toHaveCount(0);
  await expect(inQuestions.getByRole('link')).toHaveText('Java');
});

test('the first view of a new page can be changed at once, and stays when others come', async ({
  page,
}) => {
  await addPage(page, 'Java');
  const tabs = page.getByRole('tablist', { name: 'Views' }).getByRole('tab');
  await expect(tabs).toHaveText(['All']);
  await tabs.click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Delete view' })).toBeDisabled();
  await page.getByRole('menuitem', { name: 'Rename view' }).click();
  await page.getByLabel('View name').fill('Everything about Java');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Save current filters as a new view' }).click();
  await page.getByLabel('View name').fill('Weak');
  await page.keyboard.press('Enter');
  await reload(page);
  await expect(tabs).toHaveText(['Everything about Java', 'Weak']);
  await addPage(page, 'Redis');
  await expect(tabs).toHaveText(['All']);
});
