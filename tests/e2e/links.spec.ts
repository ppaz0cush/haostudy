import type { Locator, Page } from '@playwright/test';
import { addParagraph, pageEditor, panelEditor } from './editors';
import { expect, panel, test, waitUntilSaved } from './fixtures';
import { readStored } from './stored';

const list = (page: Page) => page.getByRole('listbox', { name: 'Link to' });
const option = (page: Page, name: string | RegExp) => list(page).getByRole('option', { name });
const chosen = (page: Page) => list(page).getByRole('option', { selected: true });
const title = (page: Page) => panel(page).getByRole('textbox', { name: 'Name' });
const places = (scope: Page | Locator) => scope.getByRole('region', { name: 'Appears in' });

/** Opens a concept that has no text yet and puts the cursor into its editor. */
async function openEmptyText(page: Page): Promise<void> {
  await page.goto('/concepts/cpt_raft');
  await pageEditor(page).click();
}

/** Writes a link to “Idempotency key” on the page about the rate limiter. */
async function mention(page: Page): Promise<void> {
  await page.goto('/concepts/cpt_rate-limiter');
  await addParagraph(page, pageEditor(page), 'Counters need an @idempotency k');
  await expect(chosen(page)).toContainText('Idempotency key');
  await page.keyboard.press('Enter');
  await waitUntilSaved(page);
}

test.describe('“@” in a text', () => {
  test('links a concept, writing goes on, and the concept shows where it appears', async ({
    page,
    server,
  }) => {
    await openEmptyText(page);
    await page.keyboard.type('Each attempt has an @idempotency k');
    await expect(chosen(page)).toContainText('Idempotency key');
    await page.keyboard.press('Enter');
    await expect(list(page)).toBeHidden();
    await page.keyboard.type(', and the server remembers it.');

    const line = pageEditor(page).getByText('Each attempt has an');
    await expect(line).toHaveText(
      'Each attempt has an Idempotency key, and the server remembers it.',
    );
    const link = line.getByRole('link');
    await expect(link).toHaveText('Idempotency key');
    await expect(link).toHaveAttribute('href', '/concepts/cpt_idempotency-key');

    await waitUntilSaved(page);
    const { documentId } = await readStored(server, 'concepts', 'cpt_raft');
    const { blocks } = await readStored(server, 'documents', String(documentId));
    expect(JSON.parse(String(blocks)).at(-1).content).toEqual([
      { type: 'text', text: 'Each attempt has an ', styles: {} },
      {
        type: 'link',
        href: '/concepts/cpt_idempotency-key',
        content: [{ type: 'text', text: 'Idempotency key', styles: {} }],
      },
      { type: 'text', text: ', and the server remembers it.', styles: {} },
    ]);

    await link.click();
    await expect(title(page)).toHaveText('Idempotency key');
    await expect(places(panel(page)).getByRole('link', { name: 'Raft' })).toBeVisible();
  });

  test('offers what was changed last at first, and never the text itself', async ({ page }) => {
    await openEmptyText(page);
    await page.keyboard.type('@');
    await expect(list(page).getByRole('option')).toHaveCount(8);
    await page.keyboard.type('Raft');
    await expect(option(page, /^Raft/)).toHaveCount(0);
  });

  test('creates a concept that does not exist yet', async ({ page, server }) => {
    await openEmptyText(page);
    await page.keyboard.type('Compare with @Flash sale');
    await page.keyboard.press('ArrowDown');
    await expect(chosen(page)).toHaveText('New concept “Flash sale”');
    await page.keyboard.press('Enter');
    await page.keyboard.type(' and others');
    const link = pageEditor(page).getByRole('link', { name: 'Flash sale' });
    await link.click();
    await expect(title(page)).toHaveText('Flash sale');
    await expect(places(panel(page)).getByRole('link', { name: 'Raft' })).toBeVisible();
    // The cursor is still in the other text.
    await expect(pageEditor(page)).toHaveText(/^Compare with Flash sale and others/);

    await waitUntilSaved(page);
    const id = (await link.getAttribute('href'))!.split('/').at(-1)!;
    expect(await readStored(server, 'concepts', id)).toMatchObject({ typeId: 'cho_idea' });

    // From now on it exists, whatever case somebody writes it in.
    await pageEditor(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' @flash SALE');
    await expect(list(page).getByRole('option')).toHaveText([/^Flash sale/]);
  });

  test('leaves the text alone after Escape, a space, in an e-mail address, in code and in a sentence', async ({
    page,
  }) => {
    await openEmptyText(page);
    const editor = pageEditor(page);
    await page.keyboard.type('@redis');
    await expect(list(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(list(page)).toBeHidden();
    await page.keyboard.type(' stays');
    await page.keyboard.press('Enter');

    await page.keyboard.type('ask hao@redis');
    await expect(list(page)).toBeHidden();
    await page.keyboard.press('Enter');

    await page.keyboard.type('10,000 requests @ redis');
    await expect(list(page)).toBeHidden();
    await page.keyboard.press('Enter');

    await page.keyboard.type('`x@` @Cacheable keeps the result, so nobody asks again');
    await expect(list(page)).toBeHidden();
    await page.keyboard.press('Enter');
    await page.keyboard.type('the end');

    await expect(editor.locator('.bn-block-content')).toHaveText([
      '@redis stays',
      'ask hao@redis',
      '10,000 requests @ redis',
      'x@ @Cacheable keeps the result, so nobody asks again',
      'the end',
    ]);
    await expect(editor.getByRole('link')).toHaveCount(0);
  });

  test('does not create anything when Enter ends a line that has an “@” in it', async ({
    page,
  }) => {
    await openEmptyText(page);
    const lines = ['as @levelsio says', 'npm i @tiptap/core', '@Override'];
    for (const line of lines) {
      await page.keyboard.type(line);
      await expect(option(page, /^New concept/)).toBeVisible();
      await expect(chosen(page)).toHaveCount(0);
      await page.keyboard.press('Enter');
      await expect(list(page)).toBeHidden();
    }
    // The first letter after a backtick will be code, but is not yet.
    await page.keyboard.type('`@redis');
    await expect(list(page)).toBeHidden();
    await page.keyboard.type('`');
    await page.keyboard.press('Enter');
    await expect(pageEditor(page).locator('.bn-block-content')).toHaveText([
      ...lines,
      '@redis',
      '',
    ]);
    await expect(pageEditor(page).getByRole('link')).toHaveCount(0);
  });

  test('finds names with a slash, and keeps the look of the words around it', async ({ page }) => {
    await openEmptyText(page);
    await page.keyboard.press('Control+b');
    await page.keyboard.type('see @TCP/IP');
    await expect(option(page, /TCP\/IP/)).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.keyboard.type(' first');
    await expect(pageEditor(page).locator('strong')).toHaveText(['see TCP/IP first']);
    await page.keyboard.press('Enter');
    await page.keyboard.type('/quo');
    await expect(page.getByRole('listbox').getByRole('option', { name: /Quote/ })).toBeVisible();
  });

  test('is undone in one step, and works in the side panel', async ({ page }) => {
    await page.goto('/folders/fol_everything?peek=concept:cpt_raft');
    await panelEditor(page).click();
    await page.keyboard.type('see @idempotency k');
    await expect(chosen(page)).toContainText('Idempotency key');
    await page.keyboard.press('Escape');
    await expect(list(page)).toBeHidden();
    await expect(title(page)).toHaveText('Raft');

    await page.keyboard.type(' @idempotency k');
    await expect(chosen(page)).toContainText('Idempotency key');
    await option(page, /^Idempotency key/).click();
    await expect(panelEditor(page)).toHaveText(/^see @idempotency k Idempotency key/);
    await page.keyboard.press('Control+z');
    await expect(panelEditor(page)).toHaveText(/^see @idempotency k @idempotency k/);
  });
});

test.describe('a link between texts', () => {
  test('keeps its words when the concept is renamed, and leads to the trash while it is deleted', async ({
    page,
  }) => {
    await mention(page);
    await page.goto('/concepts/cpt_idempotency-key');
    await expect(places(page).getByRole('link', { name: 'Rate limiter' })).toBeVisible();
    await page.getByRole('main').getByRole('textbox', { name: 'Name' }).fill('Request id');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Concept actions' }).click();
    await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
    await waitUntilSaved(page);

    await page.goto('/concepts/cpt_rate-limiter');
    const link = pageEditor(page).getByRole('link', { name: 'Idempotency key' });
    await link.click();
    await expect(panel(page)).toContainText('does not exist any more');
    await panel(page).getByRole('button', { name: 'Look in the trash' }).click();
    await page
      .getByRole('listitem', { name: '“Request id”' })
      .getByRole('button', { name: 'Restore' })
      .click();
    await expect(page.getByText('The trash is empty')).toBeVisible();
    await waitUntilSaved(page);
    await page.goto('/concepts/cpt_rate-limiter');
    await link.click();
    await expect(title(page)).toHaveText('Request id');
  });

  test('is not mentioned any more when it is removed, and nothing is shown then', async ({
    page,
  }) => {
    await mention(page);
    await page.goto('/concepts/cpt_idempotency-key');
    await expect(places(page).getByRole('link', { name: 'Rate limiter' })).toBeVisible();
    await places(page).getByRole('link', { name: 'Rate limiter' }).click();
    await panelEditor(page).getByText('Counters need an').click();
    await page.keyboard.press('End');
    await page.keyboard.press('Control+Backspace');
    await page.keyboard.press('Control+Backspace');
    await expect(places(page).getByRole('link', { name: 'Rate limiter' })).toBeHidden();
  });
});
