import type { Page } from '@playwright/test';
import { pageEditor } from './editors';
import { expect, reload, test, visit, waitUntilSaved } from './fixtures';

const startLine = (page: Page) => page.getByRole('group', { name: 'Start with a template' });
const headings = (page: Page) => pageEditor(page).getByRole('heading');
const list = (page: Page) => page.getByRole('region', { name: 'Templates' }).getByRole('listitem');

const DESIGN_PROBLEM = [
  'Functional requirements',
  'Non-functional requirements',
  'Core entities',
  'API',
  'High-level design',
  'Deep dives',
  'What I would say in two minutes',
];

/** Opens a concept without a text and puts the cursor into it. */
async function openEmptyText(page: Page): Promise<void> {
  await page.goto('/concepts/cpt_redis-functions');
  await pageEditor(page).click();
}

async function choose(page: Page, name: string, action: string): Promise<void> {
  await page.getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

test.describe('an empty text', () => {
  test('starts with the headings of a template, and Ctrl+Z takes them back', async ({ page }) => {
    await openEmptyText(page);
    await startLine(page).getByRole('button', { name: 'Design problem' }).click();
    await expect(headings(page)).toHaveText(DESIGN_PROBLEM);
    await expect(startLine(page)).toHaveCount(0);

    await page.keyboard.press('Control+z');
    await expect(headings(page)).toHaveCount(0);
    await expect(startLine(page)).toBeVisible();
    await page.keyboard.press('Control+Shift+z');
    await expect(headings(page)).toHaveText(DESIGN_PROBLEM);

    await headings(page).first().click();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.type('Users can buy a ticket');
    await reload(page);
    await expect(pageEditor(page)).toContainText(
      'Functional requirementsUsers can buy a ticketNon-functional requirements',
    );
  });

  test('is started with the keyboard alone, and the cursor is where to write', async ({ page }) => {
    await visit(page, '/questions');
    await page.keyboard.press('q');
    await page.keyboard.type('Design Ticketmaster');
    await page.keyboard.press('Enter');
    const answer = page.getByRole('complementary', { name: 'Question' }).locator('.bn-editor');
    await answer.click();
    await page.keyboard.press('Tab');
    await expect(startLine(page).getByRole('button', { name: 'Design problem' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(answer).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(answer.getByRole('heading').first()).toHaveText('The core problem');
    await expect(answer).toBeFocused();
    await page.keyboard.type('Too many buyers');
    await expect(answer).toContainText('The core problemToo many buyersHow to recognize it');
  });

  test('does not move when somebody just begins to write', async ({ page }) => {
    await page.goto('/questions');
    await page.getByRole('button', { name: 'New question' }).click();
    await page.keyboard.type('Design Ticketmaster');
    await page.keyboard.press('Enter');
    const panel = page.getByRole('complementary', { name: 'Question' });
    await expect(startLine(page)).toBeVisible();
    const below = panel.getByRole('heading', { name: 'Related knowledge' });
    const before = await below.boundingBox();
    await panel.locator('.bn-editor').click();
    await page.keyboard.type('I');
    await expect(startLine(page)).toHaveCount(0);
    expect(await below.boundingBox()).toEqual(before);
    await page.keyboard.press('Backspace');
    await expect(startLine(page)).toBeVisible();
  });
});

test('“/” inserts a template below what is written already', async ({ page }) => {
  await openEmptyText(page);
  await page.keyboard.type('My own words');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/story');
  await page.getByRole('option', { name: 'Story' }).click();
  await expect(headings(page)).toHaveText([
    'Situation',
    'Task',
    'Action',
    'Result',
    'What I learned',
  ]);
  await page.keyboard.type('In my last job');
  await expect(pageEditor(page)).toContainText('My own wordsSituationIn my last jobTask');
});

test('a text is saved as a template, whole or only its headings', async ({ page }) => {
  await page.goto('/concepts/cpt_redis-cluster');
  await expect(headings(page).first()).toBeVisible();
  const original = await headings(page).allInnerTexts();
  await page.getByRole('button', { name: 'Concept actions' }).click();
  await page.getByRole('menuitem', { name: 'Save as template…' }).click();
  await page.keyboard.type('Whole text');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Saved the template “Whole text”')).toBeVisible();

  await page.getByRole('button', { name: 'Concept actions' }).click();
  await page.getByRole('menuitem', { name: 'Save as template…' }).click();
  await page.keyboard.type('Only headings');
  await page.getByText('Only the headings').click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const saved = page.getByRole('dialog', { name: 'Saved the template “Only headings”' }).first();
  await saved.getByRole('button', { name: 'Open' }).click();
  await expect(page.getByLabel('Name of the template')).toHaveValue('Only headings');
  await expect(headings(page)).toHaveText(original);
  await expect(pageEditor(page)).not.toContainText('A cluster scales memory');

  // Writing in the template changes neither the text it was made of nor the one that was started with it.
  await page.getByRole('link', { name: 'All templates' }).click();
  await page.getByRole('link', { name: 'Whole text' }).click();
  await pageEditor(page).getByText('A cluster scales memory').click();
  await page.keyboard.press('Home');
  await page.keyboard.type('Changed: ');
  await waitUntilSaved(page);
  await page.goto('/concepts/cpt_redis-cluster');
  await expect(pageEditor(page)).toContainText('A cluster scales memory');
  await expect(pageEditor(page)).not.toContainText('Changed:');
});

test('templates are written, renamed, sorted and deleted in the settings', async ({
  page,
  server,
}) => {
  await page.goto('/settings/templates');
  await expect(list(page)).toContainText(['Design problem', 'Pattern', 'Coding problem', 'Story']);
  await page.getByRole('button', { name: 'Add template' }).click();
  await page.keyboard.type('Zebra');
  await page.keyboard.press('Enter');
  await expect(pageEditor(page)).toBeFocused();
  await page.keyboard.type('## Stripes');
  await expect(headings(page)).toHaveText(['Stripes']);
  await page.getByLabel('Name of the template').fill('Zebra problem');
  await page.keyboard.press('Enter');
  await reload(page);
  await expect(headings(page)).toHaveText(['Stripes']);

  await page.getByRole('link', { name: 'All templates' }).click();
  await choose(page, 'Zebra problem', 'Move up');
  await choose(page, 'Design problem', 'Delete template');
  await expect(list(page)).toContainText(['Pattern', 'Coding problem', 'Zebra problemStripes']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(list(page)).toHaveCount(5);
  await choose(page, 'Design problem', 'Delete template');
  await waitUntilSaved(page);

  // A program that writes an answer for the user finds what he wants to start with.
  const { items } = await server.request<{ items: { name: string; markdown: string }[] }>(
    'GET',
    '/templates',
  );
  expect(items.map(({ name }) => name)).toEqual([
    'Pattern',
    'Coding problem',
    'Zebra problem',
    'Story',
  ]);
  expect(items[2]!.markdown).toContain('## Stripes');

  await openEmptyText(page);
  await expect(startLine(page)).toHaveText('Start with:Pattern·Coding problem·Zebra problem·Story');
  await page.goto('/trash');
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText('The trash is empty')).toBeVisible();
  await page.goto('/settings/templates');
  await expect(list(page).first()).toContainText('Design problemFunctional requirements');
});

test('templates are not found as knowledge', async ({ page, server }) => {
  const { items } = await server.request<{ items: { id: string }[] }>('GET', '/templates');
  await page.goto(`/settings/templates/${items[0]!.id}`);
  await headings(page).first().click();
  await page.keyboard.press('End');
  await page.keyboard.type(' for xylophones');
  await waitUntilSaved(page);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('xylophones');
  await expect(page.getByRole('dialog')).toContainText('Nothing found for “xylophones”');
});
