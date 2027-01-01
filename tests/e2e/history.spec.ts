import type { Locator, Page } from '@playwright/test';
import { comeBack } from './ai';
import { addParagraph, pageEditor, panelEditor } from './editors';
import { expect, test, waitUntilSaved } from './fixtures';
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
  await page.getByRole('button', { name: 'Concept actions' }).click();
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
    await page.goto('/concepts/cpt_rate-limiter');
    const other = await context.newPage();
    await other.goto('/concepts/cpt_rate-limiter');
    await expect(pageEditor(other)).toContainText('Allows each user');
    await addParagraph(page, pageEditor(page), typed);

    await chooseAction(page, 'Version history…');
    await expect(preview(page)).toContainText(typed);
    await versions(page).nth(1).click();
    await expect(preview(page)).toContainText('Allows each user');
    await expect(preview(page)).not.toContainText(typed);
    await preview(page).getByRole('button', { name: 'Restore this version' }).click();
    await expect(history(page)).toHaveCount(0);
    // The server has done it, so another tab hears of it when he goes there.
    await comeBack(other);
    for (const tab of [page, other]) {
      await expect(pageEditor(tab)).toContainText('Allows each user');
      await expect(pageEditor(tab)).not.toContainText(typed);
    }

    await chooseAction(page, 'Version history…');
    await versions(page).nth(1).click();
    await expect(preview(page)).toContainText(typed);
    await preview(page).getByRole('button', { name: 'Restore this version' }).click();
    await expect(pageEditor(page)).toContainText(typed);
    await comeBack(other);
    await expect(pageEditor(other)).toContainText(typed);

    await undo(page, 'Restored the earlier page');
    await expect(pageEditor(page)).not.toContainText(typed);
    await comeBack(other);
    for (const tab of [page, other]) await expect(pageEditor(tab)).not.toContainText(typed);
  });

  test('has the values that another computer has overruled', async ({ page, server }) => {
    await page.goto('/concepts/cpt_message-queue');
    const title = page.getByRole('main').getByLabel('Name');
    await expect(title).toHaveText('Message queue');
    // The clock of the other computer is ahead, so that its change counts as the later one.
    await saveElsewhere(server, 'concepts', 'cpt_message-queue', (concept) => ({
      ...concept,
      title: 'Named elsewhere',
      updatedAt: '2099-01-01T00:00:00.000Z',
    }));
    await title.fill('Named here');
    await title.press('Enter');
    await expect(title).toHaveText('Named elsewhere');
    await waitUntilSaved(page);

    await chooseAction(page, 'Version history…');
    await history(page).getByRole('tab', { name: 'Details' }).click();
    const overruled = history(page).getByRole('listitem').filter({ hasText: 'Overruled' });
    await expect(overruled).toContainText('Named here');
    await overruled.getByRole('button', { name: 'Restore this value of Name' }).click();
    await page.keyboard.press('Escape');
    await expect(title).toHaveText('Named here');
  });
});

test.describe('the trash', () => {
  test('brings back a concept with its text and its lines', async ({ page }) => {
    await page.goto('/concepts/cpt_idempotency-key');
    const related = page.getByRole('main').getByRole('region');
    await expect(related.first()).toBeVisible();
    const before = await related.allInnerTexts();
    await chooseAction(page, 'Delete');
    await expect(page.getByText('It is in the trash, with its page')).toBeVisible();

    await page.goto('/concepts/cpt_idempotency-key');
    await page.getByRole('button', { name: 'Look in the trash' }).click();
    const row = entry(page, 'Idempotency key');
    await expect(row).toContainText(/\d+ lines?/);
    await restore(row);
    await expect(page.getByText('The trash is empty')).toBeVisible();

    await page.goto('/concepts/cpt_idempotency-key');
    await expect(pageEditor(page)).toContainText('The client makes an id');
    await expect.poll(() => related.allInnerTexts()).toEqual(before);
  });

  test('gives a text without an owner a place again', async ({ page, server }) => {
    await saveElsewhere(server, 'concepts', 'cpt_rate-limiter', (concept) => ({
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
    await expect(row).toContainText('Allows each user');
    await restore(row);
    await expect(page.getByText('It is on the page of “Rate limiter” now.')).toBeVisible();
    await expect(page.getByText('The trash is empty')).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'Search' }).fill('rate limiter');
    await page.getByRole('option', { name: 'Rate limiter' }).click();
    await expect(panelEditor(page)).toContainText('Allows each user');
    await undo(page, 'Restored the text');
    await expect(row).toBeVisible();
  });

  test('is found in the sidebar, among the commands and in the settings', async ({ page }) => {
    await page.goto('/folders/fol_everything');
    await openTrash(page);
    await expect(page.getByText('The trash is empty')).toBeVisible();
    await page.getByRole('link', { name: 'Everything', exact: true }).click();
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'Search' }).fill('trash');
    await page.getByRole('option', { name: 'Open trash' }).click();
    await expect(page).toHaveURL('/tech/trash');
    await page.goto('/settings/data');
    await page.getByRole('main').getByText('Open trash').click();
    await expect(page).toHaveURL('/tech/trash');
  });
});

test.describe('deleting for good', () => {
  // The server refuses the concept that comes back until the app has taken its deleted text out of it.
  test.use({ allowErrors: /status of 422/ });

  test('empties the trash, and undo in another tab still works', async ({ page, context }) => {
    await page.goto('/concepts/cpt_idempotency-key');
    await chooseAction(page, 'Delete');
    await waitUntilSaved(page);
    const other = await context.newPage();
    await other.goto('/trash');
    await other.getByRole('button', { name: 'Empty trash…' }).click();
    const question = other.getByRole('dialog', { name: 'Empty the trash?' });
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(entry(other, 'Idempotency key')).toBeVisible();
    await other.getByRole('button', { name: 'Empty trash…' }).click();
    await question.getByRole('button', { name: 'Delete for good' }).click();
    await expect(other.getByText('The trash is empty')).toBeVisible();

    await undo(page, 'Deleted');
    await waitUntilSaved(page);
    await other.goto('/concepts/cpt_idempotency-key');
    await expect(other.getByRole('main').getByLabel('Name')).toHaveValue('Idempotency key');
    await expect(pageEditor(other)).not.toContainText('The client makes an id');
  });
});
