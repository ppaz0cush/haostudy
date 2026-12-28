import type { Locator, Page } from '@playwright/test';
import { drag, expect, reload, test, waitUntilSaved } from './fixtures';
import { changeRows, loadAgain, storedTexts } from './stored';

// Chrome reports an event listener inside of Excalidraw that it does not allow. It is harmless.
// The other error is one that a test asks for.
test.use({
  allowErrors: /unload is not allowed|Simulated/,
  permissions: ['clipboard-read', 'clipboard-write'],
});

const canvas = (page: Page) => page.getByRole('dialog', { name: 'Drawing', exact: true });
const picture = (scope: Page | Locator) => scope.locator('.doc-drawing img');
const widthOf = (image: Locator) =>
  image.evaluate((element) => (element as HTMLImageElement).naturalWidth);

async function openEditor(page: Page, concept = 'redis-functions'): Promise<Locator> {
  await page.goto(`/concepts/cpt_${concept}`);
  const editor = page.locator('.bn-editor');
  await editor.click();
  return editor;
}

async function waitForCanvas(page: Page): Promise<void> {
  await expect(canvas(page).locator('canvas.interactive')).toBeVisible();
  await expect(page.locator('.excalidraw .LoadingMessage')).toHaveCount(0);
}

async function insertDrawing(page: Page): Promise<void> {
  await page.keyboard.type('/whiteboard');
  await expect(page.getByRole('option', { name: /Drawing/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await waitForCanvas(page);
}

async function drawBox(page: Page, x: number, text: string): Promise<void> {
  await page.keyboard.press('r');
  await drag(page, { x, y: 350 }, { x: x + 180, y: 440 });
  await page.keyboard.press('Enter');
  await page.keyboard.type(text);
  await page.keyboard.press('Escape');
}

async function pasteImage(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const image = document.createElement('canvas');
    image.width = 300;
    image.height = 200;
    image.getContext('2d')!.fillRect(0, 0, 300, 200);
    const blob = await new Promise<Blob | null>((resolve) => image.toBlob(resolve));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob! })]);
  });
  await page.mouse.move(700, 400);
  await page.keyboard.press('Control+v');
  await expect(page.getByTitle('Crop image')).toBeVisible();
}

async function finish(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(canvas(page)).toHaveCount(0);
  // What was focused before gets the focus back a moment later.
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
}

const open = (page: Page, text: string) =>
  page.getByRole('button', { name: `Open drawing: ${text}` });

test.describe('drawings', () => {
  test('are drawn from the block menu, shown in the text, and survive a reload', async ({
    page,
    baseURL,
  }) => {
    const external: string[] = [];
    page.on('request', (request) => {
      if (/^https?:/.test(request.url()) && !request.url().startsWith(baseURL!)) {
        external.push(request.url());
      }
    });
    const editor = await openEditor(page);
    await page.keyboard.type('Before');
    await page.keyboard.press('Enter');
    await insertDrawing(page);
    await drawBox(page, 500, 'Cân bằng tải');
    await finish(page);
    await expect(picture(editor)).toBeVisible();
    expect(await widthOf(picture(editor))).toBeGreaterThan(150);

    await reload(page);
    await expect(picture(editor)).toBeVisible();
    await expect(editor).toContainText('Before');
    await open(page, 'Cân bằng tải').click();
    await waitForCanvas(page);
    await drawBox(page, 900, 'Server');
    // The first Esc drops the selection, and the next one closes the canvas.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(canvas(page)).toHaveCount(0);
    await expect(open(page, 'Cân bằng tải, Server')).toBeVisible();
    // The drawing is selected now, and the toolbar for text has nothing to offer for it.
    await expect(page.locator('.ProseMirror-selectednode')).toBeVisible();
    await expect(page.locator('.bn-formatting-toolbar')).toHaveCount(0);

    await editor.getByText('Before').click();
    await page.keyboard.press('Control+End');
    await insertDrawing(page);
    await drawBox(page, 500, 'Another');
    await finish(page);
    await page.keyboard.type('Writing on');
    await expect(editor.locator('.bn-block-outer').last()).toHaveText('Writing on');
    expect(external).toEqual([]);
  });

  test('are saved when the page is closed in the middle of drawing', async ({ page }) => {
    await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 500, 'Half done');
    await page.reload();
    await expect(open(page, 'Half done')).toBeVisible();
    await expect(picture(page)).toBeVisible();
  });

  test('close with the Back button of the browser, and the page stays', async ({ page }) => {
    await page.goto('/knowledge');
    await page.getByRole('button', { name: 'Search' }).click();
    await page.getByRole('combobox', { name: /Search/ }).fill('Redis Functions');
    await page.keyboard.press('Enter');
    await page.locator('.bn-editor').click();
    await insertDrawing(page);
    await drawBox(page, 500, 'Kept');
    const address = page.url();
    await page.goBack();
    await expect(canvas(page)).toHaveCount(0);
    expect(page.url()).toBe(address);
    await expect(open(page, 'Kept')).toBeVisible();
    // The keyboard is where it was, and nothing is left in the history of the browser.
    await page.keyboard.type('Writing on');
    await expect(page.locator('.bn-block-outer').last()).toHaveText('Writing on');
    await page.goBack();
    await expect(page).toHaveURL(/\/knowledge$/);
    await page.goForward();
    await expect(open(page, 'Kept')).toBeVisible();
    await expect(canvas(page)).toHaveCount(0);
  });

  test('do not offer a pen, and keep the shortcuts of the app out', async ({ page }) => {
    await openEditor(page);
    await insertDrawing(page);
    await expect(page.getByTestId('toolbar-rectangle')).toBeAttached();
    await expect(page.getByTestId('toolbar-freedraw')).toBeHidden();
    await page.keyboard.press('p');
    await drag(page, { x: 500, y: 350 }, { x: 700, y: 450 });
    await page.keyboard.press('c');
    await page.keyboard.press('g');
    await page.keyboard.press('b');
    await expect(canvas(page)).toBeVisible();
    await finish(page);
    await expect(page).toHaveURL(/redis-functions/);
    await expect(page.getByText('Empty drawing')).toBeVisible();
  });

  test('are copied as a whole, and each copy is independent', async ({ page, server }) => {
    const editor = await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 500, 'Original');
    await finish(page);
    await expect(picture(editor)).toBeVisible();

    await picture(editor).hover();
    await page.getByRole('button', { name: 'Duplicate drawing' }).click();
    await expect(picture(editor)).toHaveCount(2);

    // Selecting the block and copying it with the keyboard does the same.
    await editor.locator('.bn-block-outer').last().click();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await waitForCanvas(page);
    await finish(page);
    await page.evaluate(() => navigator.clipboard.writeText(''));
    // Rarely, the drawing is not selected any more after its canvas was closed (docs/BACKLOG.md).
    await expect(async () => {
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('Control+c');
      expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Drawing');
    }).toPass();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Control+v');
    await expect(picture(editor)).toHaveCount(3);

    await picture(editor).first().hover();
    await page.getByRole('button', { name: 'Copy drawing' }).first().click();
    await waitUntilSaved(page);
    const other = await openEditor(page, 'redis-streams');
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+v');
    await expect(picture(other)).toBeVisible();

    await open(page, 'Original').click();
    await waitForCanvas(page);
    await drawBox(page, 900, 'Only here');
    await finish(page);
    await expect(open(page, 'Original, Only here')).toBeVisible();
    await waitUntilSaved(page);
    expect(await storedTexts(server)).toEqual([
      'Original',
      'Original',
      'Original',
      'Original\nOnly here',
    ]);
  });

  test('give single elements to other drawings', async ({ page }) => {
    await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 500, 'Shared');
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+c');
    await finish(page);
    await insertDrawing(page);
    await page.mouse.move(700, 400);
    await page.keyboard.press('Control+v');
    await expect(page.locator('.excalidraw')).toBeVisible();
    await page.waitForTimeout(500);
    await finish(page);
    await expect(open(page, 'Shared')).toHaveCount(2);
  });

  test('come back when the deletion of their block is undone', async ({ page }) => {
    const editor = await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 500, 'Precious');
    await finish(page);
    await expect(picture(editor)).toBeVisible();
    // The first one selects the drawing.
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await expect(picture(editor)).toHaveCount(0);
    await page.keyboard.press('Control+z');
    await expect(open(page, 'Precious')).toBeVisible();
  });

  test('that are missing do not keep the rest of the text from being pasted', async ({
    page,
    server,
  }) => {
    const editor = await openEditor(page);
    await page.keyboard.type('Text about drw_abc');
    await page.keyboard.press('Enter');
    await insertDrawing(page);
    await drawBox(page, 500, 'Gone');
    await finish(page);
    await expect(picture(editor)).toBeVisible();
    await waitUntilSaved(page);
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+c');
    await changeRows(server, 'DELETE FROM drawings');

    const other = await openEditor(page, 'redis-streams');
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+v');
    await expect(other).toContainText('Text about drw_abc');
    await expect(other).toContainText('This drawing is no longer stored');
  });

  test('have pictures without access to the app, even if one of them contains a script', async ({
    page,
    context,
    server,
  }) => {
    const editor = await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 500, 'Harmless');
    await finish(page);
    await expect(picture(editor)).toBeVisible();
    await waitUntilSaved(page);
    // Such a picture can come with a backup from somebody else, or from a program.
    const id = await page.evaluate(async () => {
      const body = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script/></svg>';
      const headers = { 'Content-Type': 'image/svg+xml' };
      const response = await fetch('/api/v1/files?name=x.svg', { method: 'POST', headers, body });
      return ((await response.json()) as { id: string }).id;
    });
    await changeRows(
      server,
      `UPDATE drawings SET preview = json_set(preview, '$.attachmentId', '${id}')`,
    );
    await page.reload();
    await expect.poll(() => widthOf(picture(editor))).toBe(9);

    // The menu of the browser offers to open an image in a new tab.
    const tab = await context.newPage();
    await tab.goto((await picture(editor).getAttribute('src'))!);
    expect(await tab.evaluate(() => window.origin)).toBe('null');
  });

  test('of a kind that this version does not know are shown, explained and never changed', async ({
    page,
    server,
  }) => {
    const editor = await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 500, 'From the future');
    await finish(page);
    await expect(picture(editor)).toBeVisible();
    await waitUntilSaved(page);
    await changeRows(
      server,
      `UPDATE drawings SET content = json_set(content, '$.format', 'hologram', '$.scene', json('{"beams":[1,2]}')),
         preview = json_set(preview, '$.contentKey', 'made by a later version')`,
    );
    const stored = async () =>
      (await server.db.prepare('SELECT * FROM drawings ORDER BY id').all()).results;
    const before = await stored();
    await loadAgain(server);
    await page.reload();

    await expect.poll(() => widthOf(picture(editor))).toBeGreaterThan(150);
    await open(page, 'From the future').click();
    await expect(canvas(page)).toContainText('cannot open “hologram” drawings');
    await finish(page);
    await expect(picture(editor)).toBeVisible();
    await editor.locator('.bn-block-outer').first().click();
    await page.keyboard.type('Writing around it');
    await waitUntilSaved(page);
    expect(await stored()).toEqual(before);
  });

  test('follow the theme, and leave the stored picture as it is', async ({ page }) => {
    const editor = await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 500, 'Day and night');
    await finish(page);
    await expect(picture(editor)).toBeVisible();
    const isInverted = () =>
      picture(editor).evaluate(async (image) =>
        (await (await fetch((image as HTMLImageElement).src)).text()).includes('invert(93%)'),
      );
    await expect.poll(isInverted).toBe(true);
    await page.getByRole('button', { name: 'Use light theme' }).click();
    await expect.poll(isInverted).toBe(false);
  });

  test('close only when a pasted image is part of them', async ({ page, server }) => {
    await openEditor(page);
    await insertDrawing(page);
    // As with a large screenshot on a slow computer.
    await page.evaluate(() => {
      const digest = crypto.subtle.digest.bind(crypto.subtle);
      crypto.subtle.digest = async (...input) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        return digest(...input);
      };
    });
    await pasteImage(page);
    await finish(page);
    await expect.poll(() => widthOf(picture(page))).toBeGreaterThan(300);
    await waitUntilSaved(page);
    const { results } = await server.db
      .prepare("SELECT content -> '$.files' AS files FROM drawings ORDER BY updated_at DESC")
      .all();
    expect(Object.keys(JSON.parse(String(results[0]!.files)) as object)).toHaveLength(1);
  });

  test('take nothing that is drawn before their images have arrived, and lose nothing', async ({
    page,
  }) => {
    await openEditor(page);
    await insertDrawing(page);
    await pasteImage(page);
    await finish(page);
    await waitUntilSaved(page);
    await page.reload();
    await expect(picture(page)).toBeVisible();

    let answer = () => {};
    const isAnswered = new Promise<void>((resolve) => (answer = resolve));
    await page.route('**/attachments/*/content', async (route) => {
      await isAnswered;
      await route.continue();
    });
    await page.getByRole('button', { name: 'Open drawing' }).click();
    await expect(canvas(page)).toBeVisible();
    // Long enough for a canvas that does not wait.
    await page.waitForTimeout(1500);
    await expect(canvas(page).locator('canvas.interactive')).toHaveCount(0);
    answer();
    await waitForCanvas(page);
    await drawBox(page, 1000, 'Next to it');
    await finish(page);
    await expect(open(page, 'Next to it')).toBeVisible();
  });

  test('return to an earlier version', async ({ page, server }) => {
    const editor = await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 400, 'Kept');
    await finish(page);
    await waitUntilSaved(page);
    await changeRows(server, "UPDATE drawings SET created_at = '2026-01-01T00:00:00.000Z'");
    await open(page, 'Kept').click();
    await waitForCanvas(page);
    await drawBox(page, 700, 'Added');
    await finish(page);
    await expect(open(page, 'Kept, Added')).toBeVisible();

    await page.getByRole('button', { name: 'Concept actions' }).click();
    await page.getByRole('menuitem', { name: 'Version history…' }).click();
    const history = page.getByRole('dialog', { name: 'Version history' });
    await history.getByRole('tab', { name: 'Drawings' }).click();
    await history.getByRole('list', { name: 'Versions' }).getByRole('button').nth(1).click();
    await history.getByRole('button', { name: 'Restore this version' }).click();
    await expect(history).toHaveCount(0);
    await expect(open(page, 'Kept')).toBeVisible();
    await expect(picture(editor)).toBeVisible();
    await waitUntilSaved(page);
    expect(await storedTexts(server)).toEqual(['Kept']);

    await page.getByRole('button', { name: 'Undo' }).last().click();
    await expect(open(page, 'Kept, Added')).toBeVisible();
  });

  test('say that they are gone when undo finds them deleted for good in another tab', async ({
    page,
    context,
    server,
  }) => {
    await openEditor(page);
    // Removing most of a text keeps a version of it, and the drawing with it.
    await page.keyboard.insertText('Functions are kept with the data. '.repeat(20));
    await page.keyboard.press('Enter');
    await insertDrawing(page);
    await drawBox(page, 500, 'Old');
    await finish(page);
    await expect(picture(page)).toBeVisible();
    const editor = page.locator('.bn-editor');
    await editor.locator('.bn-block-outer').last().click();
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await expect(picture(editor)).toHaveCount(0);
    await waitUntilSaved(page);
    await changeRows(server, "UPDATE drawings SET updated_at = '2026-01-01T00:00:00.000Z'");

    const other = await context.newPage();
    await other.goto('/trash');
    const row = other.getByRole('listitem', { name: 'Drawing' });
    await expect(row).toContainText('Old');
    await row.getByRole('button', { name: 'Delete for good…' }).click();
    await other.getByRole('dialog').getByRole('button', { name: 'Delete for good' }).click();
    await expect(other.getByText('The trash is empty')).toBeVisible();
    await other.close();

    await editor.click();
    await page.keyboard.press('Control+z');
    await expect(editor.getByText('This drawing is no longer stored')).toBeVisible();
    await expect(editor).toContainText('Functions are kept with the data.');
    await page.keyboard.press('Control+Shift+z');
    await expect(editor.locator('.doc-drawing')).toHaveCount(0);
    await waitUntilSaved(page);
  });

  test('say so when they cannot be saved', async ({ page }) => {
    await page.goto('/settings/developer');
    await page.getByRole('switch', { name: 'Saving fails' }).click();
    await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 500, 'Not saved');
    await expect(canvas(page).getByText(/could not be saved/)).toBeVisible();
  });

  test('are edited in one tab at a time, and stay open when the document changes', async ({
    page,
    context,
    server,
  }) => {
    await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 500, 'First');
    await expect.poll(() => storedTexts(server)).toEqual(['First']);

    const other = await context.newPage();
    const editor = await openEditor(other);
    await expect(open(other, 'First')).toBeVisible();
    await open(other, 'First').click();
    await expect(other.getByText('This drawing is open in another tab')).toBeVisible();
    await other.keyboard.press('Escape');
    await expect(canvas(other)).toHaveCount(0);
    await editor.locator('.bn-block-outer').last().click();
    await other.keyboard.type('Written meanwhile');
    await waitUntilSaved(other);

    await expect(canvas(page)).toBeVisible();
    await drawBox(page, 900, 'Second');
    await finish(page);
    await expect(page.locator('.bn-editor')).toContainText('Written meanwhile');
    await expect(open(other, 'First, Second')).toBeVisible();
    await open(other, 'First, Second').click();
    await waitForCanvas(other);
    await drawBox(other, 700, 'Third');
    await finish(other);
    await expect(open(page, 'First, Second, Third')).toBeVisible();
  });

  test('keep pasted images, also in a backup', async ({ page }) => {
    await openEditor(page);
    await insertDrawing(page);
    await pasteImage(page);
    await finish(page);
    await expect(picture(page)).toBeVisible();
    await waitUntilSaved(page);

    await page.goto('/settings/data');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    const file = await (await download).path();
    await page.getByLabel('Backup file').setInputFiles(file);
    await page.getByRole('button', { name: 'Restore backup' }).click();
    await page.waitForEvent('load');
    await page.goto('/concepts/cpt_redis-functions');
    await expect(picture(page)).toBeVisible();
    await page.getByRole('button', { name: 'Open drawing' }).click();
    await waitForCanvas(page);
    await drawBox(page, 1000, 'Next to it');
    await finish(page);
    await expect(open(page, 'Next to it')).toBeVisible();
    await expect.poll(() => widthOf(picture(page))).toBeGreaterThan(350);
  });

  test('show a pasted link as text, and ask no other website', async ({ page }) => {
    await openEditor(page);
    await insertDrawing(page);
    const link = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    await page.evaluate((text) => navigator.clipboard.writeText(text), link);
    await page.mouse.move(700, 400);
    await page.keyboard.press('Control+v');
    await finish(page);
    await expect(open(page, link)).toBeVisible();
  });

  test('give the focus back to a picture that was opened before the editor was there', async ({
    page,
  }) => {
    await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 500, 'Early');
    await finish(page);
    await waitUntilSaved(page);

    const editorCode = Promise.withResolvers<void>();
    await page.route(/\/(Safe|Block)Editor/, async (route) => {
      await editorCode.promise;
      await route.continue();
    });
    await page.reload();
    await open(page, 'Early').click();
    await waitForCanvas(page);
    await expect(page.locator('.bn-editor')).toHaveCount(0);
    editorCode.resolve();
    await expect(page.locator('.bn-editor')).toBeAttached();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(open(page, 'Early')).toBeFocused();
  });

  test('are never wider than the text', async ({ page }) => {
    const editor = await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 250, 'Client');
    await drawBox(page, 1150, 'Server');
    await finish(page);
    const width = async (element: Locator) => Math.round((await element.boundingBox())!.width);
    const expectToFill = async () =>
      expect.poll(async () => (await width(picture(editor))) - (await width(editor))).toBe(0);
    await expectToFill();

    // A larger width can be chosen, for a wider window. Making it smaller works at once.
    const handle = page.getByRole('separator', { name: 'Drawing width' });
    await handle.focus();
    for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowRight');
    await expectToFill();
    await page.keyboard.press('ArrowLeft');
    await expect
      .poll(async () => (await width(editor)) - (await width(picture(editor))))
      .toBeGreaterThan(0);

    await waitUntilSaved(page);
    await page.goto('/knowledge?peek=concept:cpt_redis-functions');
    await expect(picture(editor)).toBeVisible();
    await expectToFill();
  });

  test('can have a caption and another width', async ({ page }) => {
    const editor = await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 500, 'Wide');
    await finish(page);
    await picture(editor).hover();
    await page.getByLabel('Caption').fill('How it works');
    await page.getByRole('separator', { name: 'Drawing width' }).focus();
    const before = (await picture(editor).boundingBox())!.width;
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect
      .poll(async () => (await picture(editor).boundingBox())!.width)
      .toBeGreaterThan(before + 20);
    await reload(page);
    await expect(page.getByLabel('Caption')).toHaveValue('How it works');
    expect((await picture(editor).boundingBox())!.width).toBeGreaterThan(before + 20);
  });
});
