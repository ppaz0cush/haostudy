import type { Locator, Page } from '@playwright/test';
import { addParagraph, pageEditor } from './editors';
import { expect, reload, test, waitUntilSaved } from './fixtures';
import { addStoredBlocks, loseText, readStored } from './stored';

/** A 2x2 PNG. */
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mNk+M/wn4GBgYGJAQoYGRkBAB4AAwEAW1cAAAAASUVORK5CYII=';

/** Opens a concept that has no document yet and puts the cursor into its editor. */
async function openEmptyDocument(page: Page): Promise<Locator> {
  await page.goto('/concepts/cpt_raft');
  const editor = page.locator('.bn-editor');
  await editor.click();
  return editor;
}

/**
 * Pastes or drops what a browser or another program offers: text, with or without a format, an image file, or several of them.
 * Dropping happens in the middle of the element.
 */
async function insert(
  target: Locator,
  kind: 'paste' | 'drop',
  content: { html?: string; image?: string; text?: string },
): Promise<void> {
  await target.evaluate(
    (element, { type, html, image, text }) => {
      const data = new DataTransfer();
      if (text) data.setData('text/plain', text);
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
    let behind: Element = element;
    const background = (of: Element) => getComputedStyle(of).backgroundColor;
    while (background(behind) === 'rgba(0, 0, 0, 0)') behind = behind.parentElement!;
    const page = element.closest('[role=dialog]') ?? document.body;
    const range = document.createRange();
    range.selectNodeContents(element);
    return {
      color: look.color,
      background: background(behind) === background(page) ? 'that of the page' : background(behind),
      alignment: look.textAlign.replace('start', 'left').replace('end', 'right'),
      weight: look.fontWeight,
      lines: new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size,
    };
  });

/** The kind of each block, and the words of each ordinary line. */
const kindsIn = (editor: Locator): Promise<(string | null)[]> =>
  editor.locator('.bn-block-content').evaluateAll((all) =>
    all.map((one) => {
      const kind = one.getAttribute('data-content-type');
      return kind === 'paragraph' ? one.textContent : kind;
    }),
  );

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

  test('code keeps its colors next to code in a language that nobody knows', async ({
    page,
    server,
  }) => {
    const code = (id: string, language: string, text: string) => ({
      id,
      type: 'codeBlock',
      props: { language },
      content: [{ type: 'text', text, styles: {} }],
      children: [],
    });
    await addStoredBlocks(server, 'cpt_idempotency-key', [
      code('known', 'sql', 'select 1'),
      code('other-name', 'ini', 'max_connections = 100'),
      code('unknown', 'cobol', 'DISPLAY "HELLO"'),
    ]);
    await page.goto('/concepts/cpt_idempotency-key');
    const colored = (id: string) => page.locator(`.bn-editor [data-id="${id}"] span[style]`);
    await expect(colored('known').first()).toBeVisible();
    await expect(colored('other-name').first()).toBeVisible();
    await expect(page.locator('.bn-editor [data-id="unknown"]').first()).toContainText(
      'DISPLAY "HELLO"',
    );
    // Its name stays what it was, for the day when the language is supported.
    await page.locator('.bn-editor [data-id="unknown"] code').first().click();
    await page.keyboard.type('X');
    await waitUntilSaved(page);
    const { blocks } = await readStored(server, 'documents', 'doc_cpt_idempotency-key');
    expect(JSON.stringify(JSON.parse(String(blocks)))).toContain('"language":"cobol"');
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

    await page.getByRole('radio', { name: 'View' }).click();
    await expect(editor).toHaveAttribute('contenteditable', 'false');
    const table = page.getByRole('article').getByRole('table');
    await expect(table).toContainText('EVAL');
    await expect(table).toContainText('FCALL');
  });

  test('colors, alignment and line breaks look the same in the editor and in the reader', async ({
    page,
    server,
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
      block(
        'paragraph',
        { backgroundColor: 'indigo' },
        styled('teal words', { textColor: 'teal' }),
      ),
      block(
        'paragraph',
        {},
        styled('brown words', { textColor: 'brown', backgroundColor: 'amber' }),
      ),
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
      'teal words',
      'brown words',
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
    await addStoredBlocks(server, 'cpt_idempotency-key', blocks);

    for (const theme of ['dark', 'light']) {
      await page.goto('/concepts/cpt_idempotency-key');
      if (theme === 'light') await page.getByRole('button', { name: /theme/i }).first().click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(pageEditor(page)).toContainText('plain cell');
      const editor = await looks(pageEditor(page));
      await page.getByRole('button', { name: 'Concept actions' }).click();
      await page.getByRole('menuitem', { name: 'Version history…' }).click();
      const reader = page.getByRole('region', { name: 'Preview' });
      await expect(reader).toContainText('plain cell');
      expect(await looks(reader), theme).toEqual(editor);
      expect(new Set(editor.map(({ color }) => color)).size, 'different colors').toBeGreaterThan(5);
    }
  });

  test('offers the same colors for words, blocks and cells, and keeps one that is not offered any more', async ({
    page,
    server,
  }) => {
    const cell = (text: string, props = {}) => ({
      type: 'tableCell',
      content: styled(text),
      props,
    });
    await page.goto('/');
    await waitUntilSaved(page);
    await addStoredBlocks(server, 'cpt_idempotency-key', [
      block('paragraph', {}, styled('Brownwords', { textColor: 'brown' })),
      block(
        'table',
        {},
        {
          type: 'tableContent',
          rows: [{ cells: [cell('Yellowcell', { backgroundColor: 'yellow' }), cell('Plaincell')] }],
        },
      ),
    ]);
    await page.goto('/concepts/cpt_idempotency-key');
    const editor = pageEditor(page);
    const words = editor.getByText('Brownwords');
    const entries = page.getByRole('menuitem').filter({ hasText: /^(Default|[A-Z][a-z]+)$/ });
    const offered = ['Default', 'Gray', 'Red', 'Orange', 'Amber', 'Green', 'Teal', 'Blue'].concat([
      'Indigo',
      'Purple',
      'Pink',
    ]);
    const present = page.getByRole('menuitem').filter({ has: page.getByLabel('Selected') });
    const openColors = () => page.getByRole('menuitem', { name: 'Colors' }).click();
    const close = async () => {
      while ((await page.getByRole('menuitem').count()) > 0) {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);
      }
    };

    await words.dblclick();
    await page.getByRole('button', { name: 'Colors' }).click();
    await expect(entries).toHaveText([...offered, 'Brown', ...offered]);
    await expect(present).toHaveText(['Brown', 'Default']);
    await entries.filter({ hasText: 'Teal' }).last().click();
    await expect(present).toHaveText(['Brown', 'Teal']);
    await close();
    await words.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' and more');

    await words.hover();
    await page.getByRole('button', { name: 'Open block menu' }).click();
    await openColors();
    await expect(entries.filter({ hasNotText: /note|link/ })).toContainText(offered);
    await entries.filter({ hasText: 'Green' }).last().click();
    await expect(present).toHaveText(['Default', 'Green']);
    await close();

    const yellow = editor.getByText('Yellowcell');
    await yellow.hover();
    await page.locator('.bn-table-cell-handle').click();
    await openColors();
    await expect(present).toHaveText(['Default', 'Yellow']);
    await expect(entries.filter({ hasText: 'Indigo' })).toHaveCount(2);
    await close();
    await yellow.hover();
    await page.locator('.bn-table-handle').first().click();
    await openColors();
    await entries.filter({ hasText: 'Pink' }).first().click();
    await entries.filter({ hasText: 'Indigo' }).first().click();
    await expect(present).toHaveText(['Indigo', 'Default']);
    await close();

    const stored = async () => {
      const { blocks } = await readStored(server, 'documents', 'doc_cpt_idempotency-key');
      return JSON.stringify(JSON.parse(String(blocks)));
    };
    await expect.poll(stored).toContain('"backgroundColor":"yellow","textColor":"indigo"');
    expect(await stored()).toContain('"textColor":"brown","backgroundColor":"teal"');
    await page.keyboard.press('Control+z');
    await expect.poll(stored).not.toContain('indigo');
    expect(await stored()).toContain('"backgroundColor":"yellow"');
    await reload(page);
    await expect(words).toHaveText('Brownwords and more');
    await page.getByRole('radio', { name: 'View' }).click();
    const shown = page.getByRole('article').getByText('Brownwords');
    await expect(shown).toHaveCSS('color', 'oklch(0.78 0.056 50)');
  });

  test('the bar for chosen words is completely in the window, also in the side panel', async ({
    page,
  }) => {
    await page.goto('/folders/fol_everything?peek=concept:cpt_raft');
    const editor = page.getByRole('complementary', { name: 'Concept' }).locator('.bn-editor');
    await editor.click();
    await page.keyboard.type('1. Words of a list');
    for (const width of [1000, 1440, 1750]) {
      await page.setViewportSize({ width, height: 900 });
      await editor.getByText('Words of a list').dblclick();
      for (const button of ['Bold', 'Create link', 'Add note']) {
        await expect(page.getByRole('button', { name: button })).toBeInViewport({ ratio: 1 });
      }
      await page.keyboard.press('Escape');
    }
    await editor.getByText('Words of a list').dblclick();
    await page.getByRole('button', { name: 'Add note' }).click();
    await page.keyboard.type('Something about it');
    await page.keyboard.press('Escape');
    await expect(editor.locator('[data-style-type="note"]')).toBeVisible();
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

  test('the empty space below the text belongs to it', async ({ page }) => {
    const editor = await openEmptyDocument(page);
    const clickBelow = async () => {
      const box = (await editor.locator('.bn-block-outer').last().boundingBox())!;
      await page.mouse.click(box.x + 200, box.y + box.height + 15);
    };
    await page.keyboard.type('Atomic');
    await waitUntilSaved(page);
    const leave = () => page.getByRole('textbox', { name: 'Name' }).first().click();
    await leave();
    await clickBelow();
    await page.keyboard.type(' and fast');
    await expect(editor.locator('.bn-block-outer')).toHaveText(['Atomic and fast']);

    await page.keyboard.press('Enter');
    await page.keyboard.type('/table');
    await page.getByRole('option', { name: /Table/ }).first().click();
    await expect(editor.locator('table')).toBeVisible();
    await leave();
    await clickBelow();
    await page.keyboard.type('After the table');
    await expect(editor.locator('.bn-block-outer').last()).toHaveText('After the table');
  });

  test('above, between and below drawings and code, one writes and pastes as in an empty line', async ({
    page,
    server,
  }) => {
    const drawing = () => block('drawing', { drawingId: 'drw_how-kubernetes-works' });
    await page.goto('/');
    await waitUntilSaved(page);
    await addStoredBlocks(server, 'cpt_raft', [
      block('paragraph', {}, styled('Words')),
      drawing(),
      drawing(),
      block('codeBlock', { language: 'text' }, styled('code')),
      drawing(),
    ]);
    await page.goto('/concepts/cpt_raft');
    const editor = pageEditor(page);
    const kinds = () => kindsIn(editor);
    await editor.getByText('Words').click();
    await page.keyboard.press('End');
    // The first key selects the drawing, and the next one leads behind it.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await insert(editor, 'paste', { text: 'flowchart TD\n  A --> B' });
    await page.keyboard.type('Between');
    await expect
      .poll(kinds)
      .toEqual(['Words', 'drawing', 'mermaid', 'Between', 'drawing', 'codeBlock', 'drawing']);

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Above the code');
    await editor.getByText('code', { exact: true }).click();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Below it');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    // Enter opens a drawing that is selected, and not the one above the cursor.
    await page.keyboard.press('Enter');
    await page.keyboard.type('The end');
    const all = ['Words', 'drawing', 'mermaid', 'Between', 'drawing', 'Above the code'];
    await expect.poll(kinds).toEqual([...all, 'codeBlock', 'Below it', 'drawing', 'The end']);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await reload(page);
    await expect.poll(kinds).toEqual([...all, 'codeBlock', 'Below it', 'drawing', 'The end']);
  });

  test('what is pasted beside a drawing stands where the cursor is, also an image, and below a box', async ({
    page,
    server,
  }) => {
    const drawing = () => block('drawing', { drawingId: 'drw_how-kubernetes-works' });
    await page.goto('/');
    await waitUntilSaved(page);
    await addStoredBlocks(server, 'cpt_raft', [
      block('paragraph', {}, styled('Words')),
      drawing(),
      drawing(),
      block('callout', { kind: 'warning' }, styled('Box'), [drawing()]),
    ]);
    await page.goto('/concepts/cpt_raft');
    const editor = pageEditor(page);
    const kinds = () => kindsIn(editor);
    await editor.getByText('Words').click();
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await insert(editor, 'paste', { image: PNG });
    await expect(editor.locator('img[src^="blob:"]')).toHaveCount(1);
    await page.keyboard.type('Between');
    const above = ['Words', 'drawing', 'image', 'Between', 'drawing', 'callout', 'drawing'];
    await expect.poll(kinds).toEqual(above);

    await editor.getByText('Box').click();
    // Above its drawing, on it, below it, and out of the box.
    for (let count = 0; count < 4; count++) await page.keyboard.press('ArrowDown');
    await insert(editor, 'paste', { text: 'Below the box' });
    await expect.poll(kinds).toEqual([...above, 'Below the box']);
    await expect(editor.locator('.doc-callout')).not.toContainText('Below the box');
    await page.keyboard.press('Control+z');
    await expect.poll(kinds).toEqual(above);
  });

  test('a drawing that is chosen stays when the emoji window of the computer writes', async ({
    page,
    server,
  }) => {
    await page.goto('/');
    await waitUntilSaved(page);
    await addStoredBlocks(server, 'cpt_raft', [
      block('paragraph', {}, styled('Above')),
      block('drawing', { drawingId: 'drw_how-kubernetes-works' }),
      block('paragraph', {}, styled('Below')),
    ]);
    await page.goto('/concepts/cpt_raft');
    const editor = pageEditor(page);
    await editor.getByText('Above').click();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.insertText('🎉');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('End');
    await page.keyboard.insertText('🎉');
    await expect.poll(() => kindsIn(editor)).toEqual(['Above', 'drawing', 'Below🎉']);
  });

  test('typing goes on below an image that was pasted', async ({ page }) => {
    const editor = await openEmptyDocument(page);
    await page.keyboard.type('Before');
    await insert(editor, 'paste', { image: PNG });
    await expect(editor.locator('img')).toHaveJSProperty('naturalWidth', 2);
    const lines = editor.locator('.bn-block-content');
    await expect(lines).toHaveCount(3);
    await page.keyboard.press('Control+z');
    await expect(lines).toHaveText(['Before']);
    await page.keyboard.press('Control+Shift+z');
    await expect(lines).toHaveCount(3);
    await page.keyboard.type('What it shows');
    await expect(lines.nth(1).locator('img')).toHaveCount(1);
    await expect(lines.nth(2)).toHaveText('What it shows');
    await reload(page);
    await expect(lines.nth(2)).toHaveText('What it shows');
  });

  test('undo in a document does not undo anything else', async ({ page }) => {
    await page.goto('/folders/fol_everything?peek=concept:cpt_raft');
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

  test('a long page opens in the side panel and keeps what is behind', async ({ page }) => {
    await page.goto('/folders/fol_everything');
    const filter = page.getByLabel('Filter by name');
    await filter.fill('kubernetes works');
    await page.getByRole('link', { name: 'How Kubernetes works', exact: true }).click();
    const editor = page.locator('.bn-editor');
    await expect(editor).toContainText('to a running container');
    await expect(editor.getByRole('button', { name: /^Open knowledge graph/ })).toBeVisible();
    await expect(filter).toHaveValue('kubernetes works');
  });
});

test.describe('documents that the editor cannot open', () => {
  const newer = () => [
    block('paragraph', { columns: 2 }, styled('In two columns')),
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
    server,
  }) => {
    await page.goto('/folders/fol_everything');
    await waitUntilSaved(page);
    const stored = await addStoredBlocks(server, 'cpt_rate-limiter', newer());

    await page.goto('/folders/fol_everything?peek=concept:cpt_rate-limiter');
    const panel = page.getByRole('complementary', { name: 'Concept' });
    const notice = page.getByRole('status').filter({ hasText: 'can only be edited' });
    await expect(notice).toContainText('“columns”, “timeline”, “spoiler” and “mention”');
    for (const text of ['Allows each user', 'Released in 2009', 'Nested in the timeline']) {
      await expect(panel).toContainText(text);
    }
    await expect(panel).toContainText('Hidden at first');
    await expect(panel).toContainText('Salvatore');
    await expect(panel.locator('.bn-editor')).toHaveCount(0);

    // Everything else can be used as always.
    await panel.getByRole('button', { name: 'Status' }).click();
    await page.getByRole('menuitem', { name: 'Learning' }).click();
    await page.keyboard.press('Control+Shift+E');
    await expect(page).toHaveURL(/concepts\/cpt_rate-limiter/);
    await expect(notice).toBeVisible();
    await reload(page);
    await expect(page.getByRole('button', { name: 'Status' })).toContainText('Learning');
    await expect(notice).toBeVisible();
    expect(await addStoredBlocks(server, 'cpt_rate-limiter', [])).toEqual(stored);
  });

  test('keep what was just written when something unknown arrives from another tab', async ({
    page,
    server,
  }) => {
    await page.goto('/concepts/cpt_rate-limiter');
    await waitUntilSaved(page);
    await addParagraph(page, pageEditor(page), 'The last words');
    await addStoredBlocks(server, 'cpt_rate-limiter', newer());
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

test.describe('texts that are not stored any more', () => {
  // The browser reports that the server does not have them.
  test.use({ allowErrors: /status of 404/ });

  test('are announced instead of looking empty, and an earlier version can be restored', async ({
    page,
    server,
  }) => {
    await addStoredBlocks(server, 'cpt_rate-limiter', [block('paragraph', {}, styled('Later'))]);
    await page.goto('/folders/fol_everything');
    await waitUntilSaved(page);
    const id = await loseText(server, 'cpt_rate-limiter');
    await page.getByLabel('Filter by name').fill('rate');
    await page.getByRole('link', { name: 'Rate limiter', exact: true }).click();
    const panel = page.getByRole('complementary', { name: 'Concept' });
    await expect(panel).toContainText('This text is missing');
    await expect(panel.locator('.bn-editor')).toHaveCount(0);

    await panel.getByRole('button', { name: 'Version history…' }).click();
    const history = page.getByRole('dialog', { name: 'Version history' });
    await history.getByRole('button', { name: 'Restore this version' }).click();
    await expect(panel.locator('.bn-editor')).toContainText('Allows each user');
    await expect(panel).not.toContainText('This text is missing');
    await waitUntilSaved(page);
    const { plainText } = await readStored(server, 'documents', id);
    expect(plainText).toContain('Allows each user');
  });

  test('are announced in practice', async ({ page, server }) => {
    await page.goto('/folders/fol_everything');
    await waitUntilSaved(page);
    await loseText(server, 'cpt_rate-limiter');
    await page.getByLabel('Filter by name').fill('rate limiter');
    await page.getByRole('button', { name: 'Practice 1' }).click();
    await page.getByRole('button', { name: /^Show answer/ }).click();
    await expect(page.getByRole('main')).toContainText('This text is missing');
  });
});

test.describe('an error in the side panel', () => {
  // The error that the scenario causes, as a development and as a production build report it.
  test.use({ allowErrors: /React will try to recreate|Cannot (read|convert) .*undefined/ });

  test('can be closed, and leaves everything else as it is', async ({ page, server }) => {
    await page.goto('/folders/fol_everything');
    await waitUntilSaved(page);
    await addStoredBlocks(server, 'cpt_rate-limiter', [block('paragraph', {}, [{ type: 'text' }])]);
    await page.reload();
    const filter = page.getByLabel('Filter by name');
    await filter.fill('ra');
    await page.getByRole('link', { name: 'Rate limiter', exact: true }).click();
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
    await expect(filter).toHaveValue('ra');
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
    await page.getByRole('link', { name: 'Trash' }).click();
    await expect(editor).toHaveCount(0);
    answer();
    await page.goBack();
    await expect(editor.locator('img')).toHaveAttribute('src', /^blob:/);
  });

  test('keep the browser from closing the page while they are on their way', async ({ page }) => {
    let answer = () => {};
    const isRequested = new Promise<void>((resolve) => {
      void page.route(`${WEBSITE}/**`, async (route) => {
        if (route.request().resourceType() !== 'fetch') return route.abort();
        resolve();
        await new Promise<void>((next) => (answer = next));
        await route.fulfill({ contentType: 'image/png', body: Buffer.from(PNG, 'base64') });
      });
    });
    const editor = await openEmptyDocument(page);
    await page.keyboard.type('Before the image');
    await insert(editor, 'paste', { html: `<p>First</p><img src="${WEBSITE}/slow.png">` });
    await isRequested;
    const sign = page.locator('[data-phase]');
    await page.keyboard.press('Control+s');
    // Everything else is on the server by then.
    await page.waitForTimeout(1500);
    await expect(sign).toHaveText('Saving…');
    const asked = page.waitForEvent('dialog');
    void page.close({ runBeforeUnload: true });
    const question = await asked;
    expect(question.type()).toBe('beforeunload');
    await question.dismiss();

    answer();
    await expect(editor.locator('img')).toHaveAttribute('src', /^blob:/);
    await expect(sign).toHaveText('Saved');
  });

  test('are stored even if they were undone when they arrived, and come back', async ({ page }) => {
    let answer = () => {};
    const isAnswered = new Promise<void>((resolve) => (answer = resolve));
    await page.route(`${WEBSITE}/**`, async (route) => {
      if (route.request().resourceType() !== 'fetch') return route.abort();
      await isAnswered;
      const isReadable = route.request().url().endsWith('/slow.png');
      await route.fulfill({
        contentType: isReadable ? 'image/png' : 'text/html',
        body: Buffer.from(PNG, 'base64'),
      });
    });
    const editor = await openEmptyDocument(page);
    const requests = ['slow.png', 'page.html'].map((name) => page.waitForRequest(`**/${name}`));
    await insert(editor, 'paste', {
      html: `<p>First</p><img src="${WEBSITE}/slow.png"><img src="${WEBSITE}/page.html">`,
    });
    await Promise.all(requests);
    await page.keyboard.press('Control+z');
    await expect(editor.locator('img')).toHaveCount(0);

    const arrived = page.waitForEvent('requestfinished', (request) =>
      request.url().endsWith('/slow.png'),
    );
    answer();
    await arrived;
    await expect(page.getByText(/only linked/)).toHaveCount(0);
    await page.keyboard.press('Control+Shift+z');
    await expect(editor.locator('img').first()).toHaveAttribute('src', /^blob:/);
    await expect(page.getByText('1 image is only linked')).toBeVisible();
    await expect(editor.locator('img').last()).toHaveAttribute('src', /page.html$/);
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
    await expect(editor.locator('img').first()).toHaveAttribute('src', /^data:/);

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
