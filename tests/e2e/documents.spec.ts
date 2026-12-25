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
 * Adds blocks at the end of a concept's document that cannot be entered by hand, as another tab
 * with a different version of the app would do it. Returns what is stored then.
 */
async function addStoredBlocks(page: Page, conceptId: string, blocks: unknown[]): Promise<unknown> {
  return page.evaluate(
    async ([id, added]) => {
      const result = <T>(request: IDBRequest<T>) =>
        new Promise<T>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      const db = await result(indexedDB.open('haostudy'));
      const transaction = db.transaction(['concepts', 'documents', 'meta'], 'readwrite');
      const [concepts, documents, meta] = ['concepts', 'documents', 'meta'].map((name) =>
        transaction.objectStore(name),
      );
      const { documentId } = await result(concepts!.get(id));
      const document = await result(documents!.get(documentId));
      if (added.length > 0) {
        document.blocks.push(...added);
        const revision = ((await result(meta!.get('revision')))?.value ?? 0) + 1;
        const workspaceId = (await result(meta!.get('workspace'))).id;
        await result(documents!.put(document));
        await result(meta!.put({ key: 'revision', value: revision }));
        const changes = [{ table: 'documents', id: documentId, value: document }];
        const message = { type: 'saved', workspaceId, revision, changes };
        new BroadcastChannel('haostudy').postMessage(message);
      }
      db.close();
      return document;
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
    await page.goto('/');
    await waitUntilSaved(page);
    await addStoredBlocks(page, 'cpt_redis-cluster', blocks);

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
    // An image that could not be loaded is complete, too, but has no size.
    await expect(editor.locator('img')).toHaveJSProperty('complete', true);
    await expect(editor.locator('img')).not.toHaveJSProperty('naturalWidth', 0);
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

test.describe('documents that the editor cannot open', () => {
  const newer = () => [
    block('timeline', { scale: 'years' }, styled('Released in 2009'), [
      block('paragraph', {}, styled('Nested in the timeline')),
    ]),
    block('paragraph', {}, [
      ...styled('Hidden at first', { spoiler: true }),
      { type: 'mention', props: { user: 'antirez' }, content: styled('Salvatore') },
    ]),
  ];

  test('are shown for reading and stay as they are when they contain something unknown', async ({
    page,
  }) => {
    await page.goto('/knowledge');
    await waitUntilSaved(page);
    const stored = await addStoredBlocks(page, 'cpt_rate-limiting', newer());

    await page.goto('/knowledge?peek=concept:cpt_rate-limiting');
    const panel = page.getByRole('complementary', { name: 'Concept' });
    const notice = page.getByRole('status').filter({ hasText: 'can only be edited' });
    await expect(notice).toContainText('“timeline”, “spoiler” and “mention”');
    for (const text of ['A limit is a policy', 'Released in 2009', 'Nested in the timeline']) {
      await expect(panel).toContainText(text);
    }
    await expect(panel).toContainText('Hidden at first');
    await expect(panel).toContainText('Salvatore');
    await expect(panel.locator('.bn-editor')).toHaveCount(0);

    // Everything else can be used as always.
    await panel.getByRole('button', { name: 'Status' }).click();
    await page.getByRole('menuitem', { name: 'Learning' }).click();
    await page.keyboard.press('Control+Shift+E');
    await expect(page).toHaveURL(/concepts\/cpt_rate-limiting/);
    await expect(notice).toBeVisible();
    await reload(page);
    await expect(page.getByRole('button', { name: 'Status' })).toContainText('Learning');
    await expect(notice).toBeVisible();
    expect(await addStoredBlocks(page, 'cpt_rate-limiting', [])).toEqual(stored);
  });

  test('keep what was just written when something unknown arrives from another tab', async ({
    page,
  }) => {
    await page.goto('/concepts/cpt_rate-limiting');
    await waitUntilSaved(page);
    await addParagraph(page, pageEditor(page), 'The last words');
    await addStoredBlocks(page, 'cpt_rate-limiting', newer());
    const main = page.getByRole('main');
    for (const isStored of [false, true]) {
      if (isStored) await reload(page);
      await expect(main).toContainText('can only be edited');
      await expect(main).toContainText('The last words');
      await expect(main).toContainText('Released in 2009');
      await expect(pageEditor(page)).toHaveCount(0);
    }
  });
});

test.describe('an error in the side panel', () => {
  // The error that the scenario causes, as a development and as a production build report it.
  test.use({ allowErrors: /React will try to recreate|Cannot (read|convert) .*undefined/ });

  test('can be closed, and leaves everything else as it is', async ({ page }) => {
    await page.goto('/knowledge');
    await waitUntilSaved(page);
    await addStoredBlocks(page, 'cpt_rate-limiting', [block('paragraph', {}, [{ type: 'text' }])]);
    await page.reload();
    const filter = page.getByLabel('Filter concepts');
    await filter.fill('rate limiting');
    await page.getByRole('link', { name: 'Rate Limiting', exact: true }).click();
    const panel = page.getByRole('complementary', { name: 'Concept' });
    const failure = panel.getByRole('alert');
    await expect(failure).toContainText('could not be shown');

    // Another item starts without the error, and the page keeps its state.
    await panel.getByRole('button', { name: 'Next' }).click();
    await expect(panel.locator('.bn-editor')).toBeVisible();
    await expect(failure).toHaveCount(0);
    await panel.getByRole('button', { name: 'Previous' }).click();
    await failure.getByRole('button', { name: 'Close' }).click();
    await expect(panel).toHaveCount(0);
    await expect(filter).toHaveValue('rate limiting');
  });
});

test.describe('images from websites', () => {
  // A website that forbids reading its images is reported by the browser, too.
  test.use({ allowErrors: /CORS policy|Failed to load resource/ });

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

  test('are saved by "Download", and never opened with access to the app', async ({
    page,
    context,
  }) => {
    const script = "localStorage.setItem('opened', 'yes')";
    const body = `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="60"><rect width="90" height="60"/><script>${script}</script></svg>`;
    await context.route(`${WEBSITE}/**`, (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body,
        headers: {
          'access-control-allow-origin': route.request().url().includes('public') ? '*' : WEBSITE,
        },
      }),
    );
    const editor = await openEmptyDocument(page);
    await insert(editor, 'paste', {
      html: `<p>First</p><img src="${WEBSITE}/public.svg" alt="diagram.svg">
        <p>Second</p><img src="${WEBSITE}/private.svg">`,
    });
    await expect(editor.locator('img').first()).toHaveAttribute('src', /^blob:/);

    await editor.locator('img').first().click();
    const download = page.waitForEvent('download', { timeout: 5000 });
    await page.getByRole('button', { name: 'Download image' }).click();
    expect((await download).suggestedFilename()).toBe('diagram.svg');
    expect(context.pages()).toHaveLength(1);
    expect(await page.evaluate(() => localStorage.getItem('opened'))).toBeNull();

    // A linked image is opened where it comes from.
    await editor.locator('img').last().click();
    const website = context.waitForEvent('page');
    await page.getByRole('button', { name: 'Download image' }).click();
    await expect(await website).toHaveURL(`${WEBSITE}/private.svg`);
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
