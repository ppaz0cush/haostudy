import type { Locator, Page } from '@playwright/test';
import { drag, expect, reload, test, waitUntilSaved } from './fixtures';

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

async function finish(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(canvas(page)).toHaveCount(0);
  // What was focused before gets the focus back a moment later.
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
}

const open = (page: Page, text: string) =>
  page.getByRole('button', { name: `Open drawing: ${text}` });

/** The texts of a stored drawing, for what the picture alone does not tell. */
const storedTexts = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const request = indexedDB.open('haostudy');
        request.addEventListener('success', () => {
          const all = request.result.transaction('drawings').objectStore('drawings').getAll();
          all.addEventListener('success', () => {
            request.result.close();
            resolve(
              all.result
                .map((drawing) => drawing.content.plainText)
                .toSorted((a, b) => a.localeCompare(b)),
            );
          });
        });
      }),
  );

/** Brings the stored drawings into a state that otherwise takes hours or bad luck. */
const changeStored = (page: Page, change: 'lose' | 'age') =>
  page.evaluate(
    (kind) =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open('haostudy');
        request.addEventListener('success', () => {
          const transaction = request.result.transaction('drawings', 'readwrite');
          const drawings = transaction.objectStore('drawings');
          if (kind === 'lose') drawings.clear();
          else {
            const all = drawings.getAll();
            all.addEventListener('success', () => {
              for (const drawing of all.result) {
                drawings.put({ ...drawing, createdAt: '2026-01-01T00:00:00.000Z' });
              }
            });
          }
          transaction.addEventListener('complete', () => {
            request.result.close();
            resolve();
          });
        });
      }),
    change,
  );

test.describe('drawings', () => {
  test('are drawn from the block menu, shown in the text, and survive a reload', async ({
    page,
  }) => {
    const external: string[] = [];
    page.on('request', (request) => {
      if (/^https?:/.test(request.url()) && new URL(request.url()).hostname !== 'localhost') {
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

  test('are copied as a whole, and each copy is independent', async ({ page }) => {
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
    await page.keyboard.press('Control+c');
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
    expect(await storedTexts(page)).toEqual([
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

  test('that are missing do not keep the rest of the text from being pasted', async ({ page }) => {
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
    await changeStored(page, 'lose');

    const other = await openEditor(page, 'redis-streams');
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+v');
    await expect(other).toContainText('Text about drw_abc');
    await expect(other).toContainText('This drawing is no longer stored');
  });

  test('do not come back as empty shells after cleaning up', async ({ page }) => {
    await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 500, 'Old');
    await finish(page);
    await expect(picture(page)).toBeVisible();
    await waitUntilSaved(page);
    await changeStored(page, 'age');
    await page.goto('/settings/data?peek=concept:cpt_redis-functions');
    const editor = page.locator('.bn-editor');
    await expect(picture(editor)).toBeVisible();
    await editor.locator('.bn-block-outer').last().click();
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await expect(picture(editor)).toHaveCount(0);
    await page.getByRole('button', { name: 'Clean up…' }).click();
    await expect(page.getByText(/1 drawing and/)).toBeVisible();
    await page.getByRole('button', { name: 'Delete them' }).click();
    await expect(page.getByText('Cleaned up')).toBeVisible();
    await editor.click();
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
    await expect(editor.locator('.doc-drawing')).toHaveCount(0);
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
  }) => {
    await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 500, 'First');
    await expect.poll(() => storedTexts(page)).toEqual(['First']);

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
