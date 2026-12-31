import type { Locator, Page } from '@playwright/test';
import { addParagraph, pageEditor, panelEditor } from './editors';
import { expect, node, openBoard, test, waitUntilSaved } from './fixtures';
import { changeRows, saveElsewhere } from './stored';

const history = (page: Page) => page.getByRole('dialog', { name: 'Version history' });
const versions = (page: Page) =>
  history(page).getByRole('list', { name: 'Versions' }).getByRole('button');
const preview = (page: Page) => history(page).getByRole('region', { name: 'Preview' });
const entry = (page: Page, title: string) =>
  page.getByRole('list', { name: 'Deleted' }).getByRole('listitem', { name: `“${title}”` });
/** The newest message is the first one. */
const undo = (page: Page, message: string) =>
  page.getByRole('dialog', { name: message }).first().getByRole('button', { name: 'Undo' }).click();
const restore = (row: Locator) => row.getByRole('button', { name: 'Restore' }).click();

async function chooseAction(page: Page, action: string): Promise<void> {
  await page.getByRole('button', { name: /^(Concept|Board) actions$/ }).click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

async function openTrash(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Trash' }).click();
  await expect(page.getByRole('heading', { name: 'Trash' })).toBeVisible();
}

test.describe('the version history', () => {
  test('restores an earlier text, and keeps what was typed a moment ago', async ({
    page,
    context,
  }) => {
    const typed = 'Typed a moment ago.';
    await page.goto('/concepts/cpt_rate-limiting');
    const other = await context.newPage();
    await other.goto('/concepts/cpt_rate-limiting');
    await expect(pageEditor(other)).toContainText('A limit is a policy');
    await addParagraph(page, pageEditor(page), typed);

    await chooseAction(page, 'Version history…');
    await expect(preview(page)).toContainText(typed);
    await versions(page).nth(1).click();
    await expect(preview(page)).toContainText('A limit is a policy');
    await expect(preview(page)).not.toContainText(typed);
    await preview(page).getByRole('button', { name: 'Restore this version' }).click();
    await expect(history(page)).toHaveCount(0);
    for (const tab of [page, other]) {
      await expect(pageEditor(tab)).toContainText('A limit is a policy');
      await expect(pageEditor(tab)).not.toContainText(typed);
    }

    await chooseAction(page, 'Version history…');
    await versions(page).nth(1).click();
    await expect(preview(page)).toContainText(typed);
    await preview(page).getByRole('button', { name: 'Restore this version' }).click();
    for (const tab of [page, other]) await expect(pageEditor(tab)).toContainText(typed);

    await undo(page, 'Restored the earlier text');
    for (const tab of [page, other]) await expect(pageEditor(tab)).not.toContainText(typed);
  });

  test('has the values that another computer has overruled', async ({ page, server }) => {
    await page.goto('/concepts/cpt_redis-pubsub');
    const title = page.getByRole('main').getByLabel('Title');
    await expect(title).toHaveValue('Redis Pub/Sub');
    // The clock of the other computer is ahead, so that its change counts as the later one.
    await saveElsewhere(server, 'concepts', 'cpt_redis-pubsub', (concept) => ({
      ...concept,
      title: 'Named elsewhere',
      updatedAt: '2099-01-01T00:00:00.000Z',
    }));
    await title.fill('Named here');
    await title.press('Enter');
    await expect(title).toHaveValue('Named elsewhere');
    await waitUntilSaved(page);

    await chooseAction(page, 'Version history…');
    await history(page).getByRole('tab', { name: 'Details' }).click();
    const overruled = history(page).getByRole('listitem').filter({ hasText: 'Overruled' });
    await expect(overruled).toContainText('Named here');
    await overruled.getByRole('button', { name: 'Restore this value of Title' }).click();
    await page.keyboard.press('Escape');
    await expect(title).toHaveValue('Named here');
  });

  test('of a question shows its answer', async ({ page }) => {
    await page.goto('/questions');
    await page.getByRole('row').nth(2).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Version history…' }).click();
    await expect(history(page).getByRole('tab', { name: 'Answer' })).toBeVisible();
    await expect(versions(page).first()).toContainText('Present version');
  });
});

test.describe('the trash', () => {
  test('brings back a concept with its text, connections and places', async ({ page }) => {
    await page.goto('/concepts/cpt_redis-cluster');
    const related = page.getByRole('main').getByRole('region');
    await expect(related.first()).toBeVisible();
    const before = await related.allInnerTexts();
    await chooseAction(page, 'Delete everywhere');
    await expect(page.getByText('It is in the trash, with its connections')).toBeVisible();

    await page.goto('/concepts/cpt_redis-cluster');
    await page.getByRole('button', { name: 'Look in the trash' }).click();
    const row = entry(page, 'Redis Cluster');
    await expect(row).toContainText(/Concept, with its text, \d+ connections and \d+ places? on/);
    await restore(row);
    await expect(page.getByText('The trash is empty')).toBeVisible();

    await page.goto('/concepts/cpt_redis-cluster');
    await expect(pageEditor(page)).toContainText('hash slot');
    expect(await related.allInnerTexts()).toEqual(before);
    await openBoard(page, 'redis-overview');
    await expect(node(page, 'redis-cluster')).toBeVisible();
  });

  test('says what is missing as long as the board is deleted, too', async ({ page }) => {
    await page.goto('/concepts/cpt_redis-cluster');
    await chooseAction(page, 'Delete everywhere');
    await openBoard(page, 'redis-overview');
    await chooseAction(page, 'Delete board');
    await openTrash(page);

    await restore(entry(page, 'Redis Cluster'));
    await expect(page.getByText(/Still in the trash: 1 place on a board/)).toBeVisible();
    await expect(entry(page, 'Redis Cluster')).toContainText('Exists again, still missing');
    await restore(entry(page, 'Redis Overview'));
    await expect(entry(page, 'Redis Overview')).toHaveCount(0);
    await restore(entry(page, 'Redis Cluster'));
    await expect(page.getByText('The trash is empty')).toBeVisible();
    await openBoard(page, 'redis-overview');
    await expect(node(page, 'redis-cluster')).toBeVisible();
  });

  test('gives a text without an owner a place again', async ({ page, server }) => {
    await saveElsewhere(server, 'concepts', 'cpt_rate-limiting', (concept) => ({
      ...concept,
      documentId: null,
    }));
    const longAgo = "'2026-01-01T00:00:00.000Z'";
    await changeRows(
      server,
      `UPDATE documents SET created_at = ${longAgo}, updated_at = ${longAgo}`,
    );
    await page.goto('/trash');
    const row = page.getByRole('listitem', { name: 'Text' });
    await expect(row).toContainText('A limit is a policy');
    await restore(row);
    await expect(page.getByText('It is in the concept “Restored text” now.')).toBeVisible();
    await expect(page.getByText('The trash is empty')).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'Search' }).fill('Restored text');
    await page.getByRole('option', { name: 'Restored text' }).click();
    await expect(panelEditor(page)).toContainText('A limit is a policy');
    await undo(page, 'Restored the text');
    await expect(row).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText('A limit is a policy');
  });

  test('is found in the sidebar, among the commands and in the settings', async ({ page }) => {
    await page.goto('/knowledge');
    await openTrash(page);
    await expect(page.getByText('The trash is empty')).toBeVisible();
    await page.getByRole('link', { name: 'Knowledge' }).click();
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'Search' }).fill('trash');
    await page.getByRole('option', { name: 'Open trash' }).click();
    await expect(page).toHaveURL('/main/trash');
    await page.goto('/settings/data');
    await page.getByRole('main').getByText('Open trash').click();
    await expect(page).toHaveURL('/main/trash');
  });
});

test.describe('deleting for good', () => {
  // The server refuses the concept that comes back until the app has taken its deleted text out of it.
  test.use({ allowErrors: /status of 422/ });

  test('empties the trash, and undo in another tab still works', async ({ page, context }) => {
    await page.goto('/concepts/cpt_redis-cluster');
    await chooseAction(page, 'Delete everywhere');
    await waitUntilSaved(page);
    const other = await context.newPage();
    await other.goto('/trash');
    await other.getByRole('button', { name: 'Empty trash…' }).click();
    const question = other.getByRole('dialog', { name: 'Empty the trash?' });
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(entry(other, 'Redis Cluster')).toBeVisible();
    await other.getByRole('button', { name: 'Empty trash…' }).click();
    await question.getByRole('button', { name: 'Delete for good' }).click();
    await expect(other.getByText('The trash is empty')).toBeVisible();

    await undo(page, 'Deleted');
    await waitUntilSaved(page);
    await openBoard(other, 'redis-overview');
    await expect(node(other, 'redis-cluster')).toBeVisible();
    await other.goto('/concepts/cpt_redis-cluster');
    await expect(other.getByRole('main').getByLabel('Title')).toHaveValue('Redis Cluster');
    await expect(pageEditor(other)).not.toContainText('hash slot');
  });
});
