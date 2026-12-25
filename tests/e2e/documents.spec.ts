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

/**
 * Pastes or drops what a browser or another program offers: formatted text, an image file, or both.
 * Dropping happens in the middle of the element.
 */
async function insert(
  target: Locator,
  kind: 'paste' | 'drop',
  content: { html?: string; image?: string },
): Promise<void> {
  await target.evaluate(
    (element, { type, html, image }) => {
      const data = new DataTransfer();
      if (html) data.setData('text/html', html);
      if (image) {
        const bytes = Uint8Array.from(atob(image), (character) => character.charCodeAt(0));
        data.items.add(new File([bytes], 'diagram.png', { type: 'image/png' }));
      }
      const { left, top, width, height } = element.getBoundingClientRect();
      const options = { bubbles: true, cancelable: true };
      element.dispatchEvent(
        type === 'paste'
          ? new ClipboardEvent('paste', { ...options, clipboardData: data })
          : new DragEvent('drop', {
              ...options,
              dataTransfer: data,
              clientX: left + width / 2,
              clientY: top + height / 2,
            }),
      );
    },
    { type: kind, ...content },
  );
}

const WEBSITE = 'https://website.example';

/** A website whose images can be shown by others. Only one of them may also be read by scripts. */
async function openWebsite(page: Page): Promise<void> {
  await page.route(`${WEBSITE}/**`, (route) =>
    route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(PNG, 'base64'),
      headers: {
        // Playwright would allow everybody to read it if this was missing.
        'access-control-allow-origin': route.request().url().endsWith('/public.png')
          ? '*'
          : WEBSITE,
      },
    }),
  );
}

/** Whether all images are shown although the website does not exist any more. */
async function expectStoredImages(page: Page, count: number): Promise<void> {
  await waitUntilSaved(page);
  await page.unroute(`${WEBSITE}/**`);
  await page.route(`${WEBSITE}/**`, (route) => route.abort());
  await page.reload();
  const images = page.locator('.bn-editor img');
  await expect(images).toHaveCount(count);
  for (const image of await images.all()) await expect(image).toHaveJSProperty('naturalWidth', 2);
}

/**
 * Puts content into the database that cannot be entered by hand, as if the app had been closed with it.
 * The concept must have a document.
 */
async function storeBlocks(page: Page, conceptId: string, blocks: unknown[]): Promise<void> {
  await page.goto('/');
  await waitUntilSaved(page);
  // A page without the app, so that nothing else writes.
  await page.goto('/favicon.svg');
  await page.evaluate(
    async ([id, changed]) => {
      const result = <T>(request: IDBRequest<T>) =>
        new Promise<T>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      const db = await result(indexedDB.open('haostudy'));
      const transaction = db.transaction(['concepts', 'documents'], 'readwrite');
      const documents = transaction.objectStore('documents');
      const concept = await result(transaction.objectStore('concepts').get(id));
      const document = await result(documents.get(concept.documentId));
      await result(documents.put({ ...document, blocks: changed }));
      db.close();
    },
    [conceptId, blocks] as const,
  );
}

const styled = (text: string, styles = {}) => [{ type: 'text', text, styles }];

let blockCount = 0;
const block = (type: string, props: object, content?: unknown, children: unknown[] = []) => ({
  id: `block${blockCount++}`,
  type,
  props,
  content,
  children,
});

/** What a reader sees of a piece of text: its color, what is behind it, its alignment, weight and lines. */
const lookOf = (container: Locator, text: string) =>
  container.getByText(text).evaluate((element) => {
    const look = getComputedStyle(element);
    let behind = element;
    const background = () => getComputedStyle(behind).backgroundColor;
    while (background() === 'rgba(0, 0, 0, 0)') behind = behind.parentElement!;
    const range = document.createRange();
    range.selectNodeContents(element);
    return {
      color: look.color,
      background: background(),
      alignment: look.textAlign.replace('start', 'left').replace('end', 'right'),
      weight: look.fontWeight,
      lines: new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size,
    };
  });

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

  test('colors, alignment and line breaks look the same in the editor and in the reader', async ({
    page,
  }) => {
    const cell = (text: string, props = {}) => ({
      type: 'tableCell',
      content: styled(text),
      props,
    });
    const blocks = [
      block('paragraph', {}, styled('green text', { textColor: 'green' })),
      block('paragraph', {}, styled('blue mark', { backgroundColor: 'blue' })),
      block(
        'paragraph',
        { textColor: 'red', backgroundColor: 'yellow', textAlignment: 'right' },
        styled('red block\nwith two lines'),
        [block('paragraph', {}, styled('nested block'))],
      ),
      block('quote', {}, styled('plain quote')),
      block('quote', { textColor: 'purple' }, styled('purple quote')),
      block('checkListItem', { checked: true }, styled('done task')),
      block(
        'table',
        {},
        {
          type: 'tableContent',
          headerRows: 1,
          rows: [
            { cells: [cell('plain header'), cell('pink header', { backgroundColor: 'pink' })] },
            { cells: [cell('orange cell', { textColor: 'orange' }), cell('plain cell')] },
          ],
        },
      ),
    ];
    const texts = ['green text', 'blue mark', 'red block', 'nested block', 'plain quote'].concat([
      'purple quote',
      'done task',
      'plain header',
      'pink header',
      'orange cell',
      'plain cell',
    ]);
    const looks = (container: Locator) =>
      Promise.all(texts.map(async (text) => ({ text, ...(await lookOf(container, text)) })));
    await storeBlocks(page, 'cpt_redis-cluster', blocks);

    for (const theme of ['dark', 'light']) {
      await page.goto('/concepts/cpt_redis-cluster');
      if (theme === 'light') await page.getByRole('button', { name: /theme/i }).first().click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(pageEditor(page)).toContainText('plain cell');
      const editor = await looks(pageEditor(page));
      await page.goto('/topics/top_redis');
      const section = page.getByRole('region', { name: 'Redis Cluster' });
      await expect(section).toContainText('plain cell');
      expect(await looks(section), theme).toEqual(editor);
      expect(new Set(editor.map(({ color }) => color)).size, 'different colors').toBeGreaterThan(5);
    }
  });

  test('a pasted image is stored with the document', async ({ page }) => {
    const editor = await openEmptyDocument(page);
    await page.keyboard.type('Before the image');
    await insert(editor, 'paste', { image: PNG });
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

test.describe('images from websites', () => {
  // A website that forbids reading its images is reported by the browser, too.
  test.use({ allowErrors: [/CORS policy|Failed to load resource/] });

  test('are stored when the image itself is copied or dragged', async ({ page }) => {
    await openWebsite(page);
    const editor = await openEmptyDocument(page);
    await page.keyboard.type('Two diagrams');
    const html = `<meta charset='utf-8'><img src="${WEBSITE}/private.png" alt="A diagram">`;
    await insert(editor, 'paste', { html, image: PNG });
    await expect(editor.locator('img')).toHaveCount(1);
    await insert(editor.getByText('Two diagrams'), 'drop', { html, image: PNG });
    await expect(editor.locator('img')).toHaveCount(2);
    await expectStoredImages(page, 2);
    await expect(page.getByText(/only linked/)).toHaveCount(0);
  });

  test('are stored with a pasted article if possible, and the others are announced', async ({
    page,
  }) => {
    await openWebsite(page);
    const editor = await openEmptyDocument(page);
    await insert(editor, 'paste', {
      html: `<h2>An article</h2><p>First</p><img src="${WEBSITE}/public.png">
        <p>Second</p><img src="${WEBSITE}/private.png">
        <p>Third</p><img src="data:image/png;base64,${PNG}">`,
    });
    await expect(page.getByText('1 image is only linked')).toBeVisible();
    await expect(editor).toContainText('Third');
    const sources = () =>
      editor
        .locator('img')
        .evaluateAll((images) => images.map((image) => image.getAttribute('src')!.split(':')[0]));
    await expect.poll(sources).toEqual(['blob', 'https', 'blob']);

    // Storing the images is not a step of its own.
    await page.keyboard.press('Control+z');
    await expect(editor).not.toContainText('An article');
    await page.keyboard.press('Control+Shift+z');
    await expect.poll(sources).toEqual(['blob', 'https', 'blob']);
  });

  test('are stored even if the page is left before they have arrived', async ({ page }) => {
    let answer = () => {};
    const isRequested = new Promise<void>((resolve) => {
      void page.route(`${WEBSITE}/**`, async (route) => {
        // The image that is shown and the copy that is stored are requested separately.
        if (route.request().resourceType() !== 'fetch') return route.abort();
        resolve();
        await new Promise<void>((next) => (answer = next));
        await route.fulfill({ contentType: 'image/png', body: Buffer.from(PNG, 'base64') });
      });
    });
    const editor = await openEmptyDocument(page);
    await insert(editor, 'paste', { html: `<p>First</p><img src="${WEBSITE}/slow.png">` });
    await isRequested;
    await page.getByRole('link', { name: 'Boards' }).click();
    await expect(editor).toHaveCount(0);
    answer();
    await page.goBack();
    await expect(editor.locator('img')).toHaveAttribute('src', /^blob:/);
  });

  test('do not replace a table that comes with a picture of itself', async ({ page }) => {
    const editor = await openEmptyDocument(page);
    await insert(editor, 'paste', {
      html: '<table><tr><td>Mode</td><td>Loss</td></tr><tr><td>RDB</td><td>minutes</td></tr></table>',
      image: PNG,
    });
    await expect(editor.locator('table')).toContainText('minutes');
    await expect(editor.locator('img')).toHaveCount(0);
  });
});
