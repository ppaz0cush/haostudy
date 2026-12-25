import type { Locator, Page } from '@playwright/test';
import { expect, reload, test, waitUntilSaved } from './fixtures';

/** A 2x2 PNG. */
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mNk+M/wn4GBgYGJAQoYGRkBAB4AAwEAW1cAAAAASUVORK5CYII=';

/** Opens a concept that has no document yet and puts the cursor into its editor. */
async function openEmptyDocument(page: Page): Promise<Locator> {
  await page.goto('/concepts/cpt_redis-functions');
  const editor = page.locator('.bn-editor');
  await editor.click();
  return editor;
}

async function pasteImage(editor: Locator): Promise<void> {
  await editor.evaluate((element, base64) => {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], 'diagram.png', { type: 'image/png' }));
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  }, PNG);
}

const pageEditor = (page: Page) => page.getByRole('main').locator('.bn-editor');
const panelEditor = (page: Page) =>
  page.getByRole('complementary', { name: 'Concept' }).locator('.bn-editor');

/** Adds a paragraph at the end of the document about rate limiting. */
async function addParagraph(page: Page, editor: Locator, text: string): Promise<void> {
  await editor.getByText('A limit is a policy').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type(text);
}

test.describe('documents', () => {
  test('rich text written with the keyboard survives a reload', async ({ page }) => {
    const editor = await openEmptyDocument(page);
    await page.keyboard.type('## Why functions');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Stored ');
    await page.keyboard.press('Control+b');
    await page.keyboard.type('with the data');
    await page.keyboard.press('Control+b');
    await page.keyboard.type(', not sent by clients.');
    await page.keyboard.press('Enter');
    await page.keyboard.type('- persisted');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.type('and replicated');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('[] try it');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('```lua ');
    await page.keyboard.type("redis.register_function('hello', function() return 1 end)");

    const check = async () => {
      await expect(editor.getByRole('heading', { level: 2 })).toHaveText('Why functions');
      await expect(editor.locator('strong')).toHaveText('with the data');
      await expect(editor.locator('.bn-block-group .bn-block-group')).toHaveText('and replicated');
      await expect(editor.locator('[data-content-type=checkListItem]')).toHaveText('try it');
      await expect(editor.locator('[data-content-type=codeBlock]')).toContainText('hello');
    };
    await check();
    await reload(page);
    await check();
    // The editor's highlighting has arrived when the code consists of colored parts.
    await expect(editor.locator('[data-content-type=codeBlock] span[style]').first()).toBeVisible();
  });

  test('blocks are inserted from the slash menu, and the reader shows them the same way', async ({
    page,
  }) => {
    const editor = await openEmptyDocument(page);
    await page.keyboard.type('/table');
    await page.getByRole('option', { name: /Table/ }).first().click();
    await editor.locator('td, th').first().click();
    await page.keyboard.type('EVAL');
    await page.keyboard.press('Tab');
    await page.keyboard.type('FCALL');
    await waitUntilSaved(page);
    await expect(editor.locator('table')).toContainText('FCALL');

    // Add it to the fundamentals, which use the reader instead of the editor.
    await page.goto('/topics/top_redis');
    await page.getByRole('button', { name: 'Choose concepts' }).click();
    await page.getByRole('combobox', { name: 'Concepts' }).fill('redis functions');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    const section = page.getByRole('region', { name: 'Redis Functions' });
    await expect(section.getByRole('table')).toContainText('EVAL');
    await expect(section.getByRole('table')).toContainText('FCALL');
  });

  test('a pasted image is stored with the document', async ({ page }) => {
    const editor = await openEmptyDocument(page);
    await page.keyboard.type('Before the image');
    await pasteImage(editor);
    const image = editor.locator('img');
    await expect(image).toHaveJSProperty('naturalWidth', 2);
    await reload(page);
    await expect(image).toHaveJSProperty('naturalWidth', 2);
    await expect(editor).toContainText('Before the image');
  });

  test('undo in a document does not undo anything else', async ({ page }) => {
    await page.goto('/knowledge?peek=concept:cpt_redis-functions');
    const panel = page.getByRole('complementary', { name: 'Concept' });
    await panel.getByRole('button', { name: 'Status' }).click();
    await page.getByRole('menuitem', { name: 'Learning' }).click();
    await panel.locator('.bn-editor').click();
    await page.keyboard.type('One sentence.');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await expect(panel.locator('.bn-editor')).not.toContainText('One sentence.');
    await expect(panel.getByRole('button', { name: 'Status' })).toContainText('Learning');
  });

  test('large documents open quickly in the side panel and keep the page behind', async ({
    page,
  }) => {
    await page.goto('/knowledge');
    await page.getByLabel('Filter concepts').fill('redis cluster');
    await page
      .getByRole('row', { name: /Redis Cluster/ })
      .getByRole('link')
      .click();
    const editor = page.locator('.bn-editor');
    await expect(editor.locator('img')).toHaveJSProperty('complete', true);
    await expect(editor.locator('table')).toContainText('MOVED');
    await expect(page.getByLabel('Filter concepts')).toHaveValue('redis cluster');
  });

  test('a document that is open on the page and in the side panel keeps what is written in both', async ({
    page,
  }) => {
    await page.goto('/concepts/cpt_rate-limiting?peek=concept:cpt_rate-limiting');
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
    await page.goto('/concepts/cpt_redis-functions?peek=concept:cpt_rate-limiting');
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
    const other = await context.newPage();
    for (const tab of [page, other]) {
      await tab.goto('/concepts/cpt_rate-limiting');
      await expect(pageEditor(tab)).toContainText('A limit is a policy');
    }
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
    await expect(pageEditor(page)).toContainText('A limit is a policy');
    await reload(page);
    await expect(pageEditor(page)).toContainText('From the other tab.');
    await expect(pageEditor(page)).not.toContainText('From this tab.');
  });
});
