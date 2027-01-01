import type { BrowserContext, Locator, Page } from '@playwright/test';
import { addParagraph, pageEditor, panelEditor } from './editors';
import { expect, reload, test } from './fixtures';

/** Opens a page in a second tab, too. */
async function openTwice(
  page: Page,
  context: BrowserContext,
  [id, text]: [id: string, text: string] = ['cpt_rate-limiter', 'Allows each user'],
): Promise<Page> {
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await tab.goto(`/concepts/${id}`);
    await expect(pageEditor(tab)).toContainText(text);
  }
  await page.bringToFront();
  return other;
}

test.describe('a document that is open in several places', () => {
  // One scenario is about a server that does not answer.
  test.use({ allowErrors: /net::ERR_FAILED/ });

  test('the page and the side panel keep what is written in both', async ({ page }) => {
    await page.goto('/concepts/cpt_rate-limiter?peek=concept:cpt_rate-limiter');
    await addParagraph(page, pageEditor(page), 'Written on the page.');
    await expect(panelEditor(page)).toContainText('Written on the page.');
    await addParagraph(page, panelEditor(page), 'Written in the panel.');
    // Going on at once in the other one, without a pause.
    await addParagraph(page, pageEditor(page), 'And on the page again.');
    for (const editor of [pageEditor(page), panelEditor(page)]) {
      await expect(editor).toContainText('Written on the page.');
      await expect(editor).toContainText('Written in the panel.');
      await expect(editor).toContainText('And on the page again.');
    }
    await reload(page);
    await expect(pageEditor(page)).toContainText('Written on the page.');
    await expect(pageEditor(page)).toContainText('Written in the panel.');
    await expect(pageEditor(page)).toContainText('And on the page again.');
  });

  test('the last words before opening the panel as a page are shown there and stay', async ({
    page,
  }) => {
    // From one concept to another, so that the page is there before the panel has saved.
    await page.goto('/concepts/cpt_raft?peek=concept:cpt_rate-limiter');
    await addParagraph(page, panelEditor(page), 'The last words.');
    await page.keyboard.press('Control+Shift+E');
    await expect(pageEditor(page)).toContainText('The last words.');
    await addParagraph(page, pageEditor(page), 'More on the page.');
    await reload(page);
    await expect(pageEditor(page)).toContainText('The last words.');
    await expect(pageEditor(page)).toContainText('More on the page.');
  });

  test('undo takes back what was written here, not what another tab wrote', async ({
    page,
    context,
  }) => {
    const other = await openTwice(page, context);
    await addParagraph(page, pageEditor(page), 'From this tab.');
    await expect(pageEditor(other)).toContainText('From this tab.');
    await addParagraph(other, pageEditor(other), 'From the other tab.');
    await expect(pageEditor(page)).toContainText('From the other tab.');

    await page.bringToFront();
    // The cursor is still where it was.
    await page.keyboard.type(' Typed later.');
    await expect(pageEditor(page).getByText('From this tab.')).toHaveText(
      'From this tab. Typed later.',
    );
    for (let count = 0; count < 5; count++) await page.keyboard.press('Control+z');
    await expect(pageEditor(page)).not.toContainText('From this tab.');
    await expect(pageEditor(page)).toContainText('From the other tab.');
    await expect(pageEditor(page)).toContainText('Allows each user');
    await reload(page);
    await expect(pageEditor(page)).toContainText('From the other tab.');
    await expect(pageEditor(page)).not.toContainText('From this tab.');
  });

  test('undoing a move leaves what was written elsewhere in the moved block', async ({ page }) => {
    await page.goto('/concepts/cpt_rate-limiter?peek=concept:cpt_rate-limiter');
    await addParagraph(page, pageEditor(page), 'To be moved.');
    const last = (editor: Locator) => editor.locator('.bn-block-content').last();
    const moved = (editor: Locator) =>
      editor.locator('.bn-block-content', { hasText: 'To be moved.' });
    await moved(panelEditor(page)).click();
    await page.keyboard.press('Control+Shift+ArrowUp');
    await expect(last(pageEditor(page))).not.toHaveText('To be moved.');

    await moved(pageEditor(page)).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' KEEP THIS.');
    await expect(moved(panelEditor(page))).toHaveText('To be moved. KEEP THIS.');

    await moved(panelEditor(page)).click();
    await page.keyboard.press('Control+z');
    await expect(last(panelEditor(page))).toHaveText('To be moved. KEEP THIS.');
    await expect(last(pageEditor(page))).toHaveText('To be moved. KEEP THIS.');
    await reload(page);
    await expect(last(pageEditor(page))).toHaveText('To be moved. KEEP THIS.');
  });

  test('a block that is moved in both places is there once after undoing one move', async ({
    page,
  }) => {
    await page.goto('/concepts/cpt_rate-limiter?peek=concept:cpt_rate-limiter');
    await addParagraph(page, pageEditor(page), 'To be moved.');
    const moved = (editor: Locator) =>
      editor.locator('.bn-block-content', { hasText: 'To be moved.' });
    /** How many blocks follow it. */
    const below = (editor: Locator) =>
      moved(editor).evaluate((element) => {
        const all = [...element.closest('.bn-editor')!.querySelectorAll('.bn-block-content')];
        return all.length - 1 - all.indexOf(element);
      });
    const editors = [panelEditor(page), pageEditor(page)] as const;
    for (const [count, editor] of editors.entries()) {
      await moved(editor).click();
      await page.keyboard.press('Control+Shift+ArrowUp');
      for (const each of editors) await expect.poll(() => below(each)).toBe(count + 1);
    }
    await moved(panelEditor(page)).click();
    await page.keyboard.press('Control+z');
    // Typing in it shows whether both editors still mean the same block.
    await moved(pageEditor(page)).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' Once.');
    for (const editor of editors) {
      await expect(moved(editor)).toHaveText('To be moved. Once.');
      await expect.poll(() => below(editor)).toBe(2);
    }
    await reload(page);
    await expect(moved(pageEditor(page))).toHaveText('To be moved. Once.');
  });

  test('typing goes on in the same cell while others change elsewhere', async ({
    page,
    context,
  }) => {
    const other = await openTwice(page, context, ['cpt_isolation-levels', 'Serializable']);
    const cell = (tab: Page, text: string) => pageEditor(tab).locator('td, th', { hasText: text });
    await cell(page, 'Read committed').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' to keep');
    await expect(cell(other, 'Read committed to keep')).toBeVisible();

    await other.bringToFront();
    for (const text of ['Repeatable read', 'Serializable']) {
      await cell(other, text).click();
      await other.keyboard.press('End');
      await other.keyboard.type(' (new)');
    }
    await expect(cell(page, 'Serializable (new)')).toBeVisible();
    await expect(cell(page, 'Repeatable read (new)')).toBeVisible();

    await page.bringToFront();
    await page.keyboard.type(' for each key');
    await expect(cell(other, 'Read committed')).toHaveText('Read committed to keep for each key');
  });

  test('typing goes on when somebody else writes the first words', async ({ page, context }) => {
    const address = '/concepts/cpt_raft';
    await page.goto(address);
    await pageEditor(page).click();
    const other = await context.newPage();
    await other.goto(address);
    await pageEditor(other).click();
    await other.keyboard.type('Written first.');
    await expect(pageEditor(page)).toContainText('Written first.');

    // The cursor was in the empty document. Outside of it, the first “c” would open “New concept”.
    await page.bringToFront();
    await page.keyboard.type('Such words go on for a while.');
    for (const tab of [page, other]) {
      await expect(pageEditor(tab)).toContainText('Written first.');
      await expect(pageEditor(tab)).toContainText('Such words go on for a while.');
    }
    await reload(page);
    // Each of them in a line of its own, and not as one sentence.
    await expect(pageEditor(page).getByText('Written first.', { exact: true })).toBeVisible();
    await expect(
      pageEditor(page).getByText('Such words go on for a while.', { exact: true }),
    ).toBeVisible();
  });

  test('the first words on the page leave the cursor in the side panel', async ({ page }) => {
    await page.goto('/concepts/cpt_raft?peek=concept:cpt_raft');
    await pageEditor(page).click();
    await page.keyboard.type('Written first.');
    // Leaving the page's editor saves its text, just when the panel gets the cursor.
    await panelEditor(page).click();
    await page.keyboard.type('Such words go on for a while.');
    for (const editor of [pageEditor(page), panelEditor(page)]) {
      await expect(editor).toContainText('Written first.');
      await expect(editor).toContainText('Such words go on for a while.');
    }
    await reload(page);
    await expect(pageEditor(page)).toContainText('Written first.');
    await expect(pageEditor(page)).toContainText('Such words go on for a while.');
  });

  test('first words that cannot be loaded are announced and do not stop the typing', async ({
    page,
    context,
  }) => {
    await page.route('**/records/documents/**', (route) =>
      route.request().method() === 'GET' ? route.abort() : route.fallback(),
    );
    const address = '/concepts/cpt_raft';
    await page.goto(address);
    await pageEditor(page).click();
    const other = await context.newPage();
    await other.goto(address);
    await pageEditor(other).click();
    await other.keyboard.type('Written first.');
    await expect(page.getByText('could not be loaded')).toBeVisible();

    await page.bringToFront();
    await page.keyboard.type('Such words go on for a while.');
    // Saving combines both, although this tab has never seen the other text.
    for (const tab of [page, other]) {
      await expect(pageEditor(tab)).toContainText('Written first.');
      await expect(pageEditor(tab)).toContainText('Such words go on for a while.');
    }
    await expect(page.getByText('could not be loaded')).toHaveCount(0);
  });
});
