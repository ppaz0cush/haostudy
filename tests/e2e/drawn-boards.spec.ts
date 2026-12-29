import type { Page } from '@playwright/test';
import { comeBack, connectAi, type Ai } from './ai';
import { canvas as documentCanvas, drawBox, finish, insertDrawing, pasteImage } from './canvas';
import { panelEditor } from './editors';
import { drag, expect, sidebar, test, visit, waitUntilSaved } from './fixtures';

// Chrome reports an event listener inside of Excalidraw that it does not allow. It is harmless.
test.use({
  allowErrors: /unload is not allowed/,
  permissions: ['clipboard-read', 'clipboard-write'],
});

const X = 700;
const mode = (page: Page, name: 'View' | 'Edit') => page.getByRole('radio', { name, exact: true });
const bar = (page: Page) => page.getByRole('toolbar', { name: 'Link' });
const inBar = (page: Page, name: string | RegExp) => bar(page).getByRole('button', { name });
const panel = (page: Page, type: 'Concept' | 'Question' = 'Concept') =>
  page.getByRole('complementary', { name: type });
const titleInPanel = (page: Page) => panel(page).getByRole('textbox', { name: 'Title' });
const surface = (page: Page) => page.getByRole('main').locator('canvas.interactive');
const picker = (page: Page) => page.getByPlaceholder(/Find a concept or question/);

async function ready(page: Page): Promise<void> {
  await expect(surface(page)).toBeVisible();
  await expect(page.locator('.excalidraw .LoadingMessage')).toHaveCount(0);
}

/** An empty one, which opens for drawing. */
async function newDrawing(page: Page, name: string): Promise<void> {
  await page.goto('/boards');
  await page.getByRole('button', { name: 'New board' }).click();
  await page.getByRole('textbox', { name: 'Board name' }).fill(name);
  await page.getByRole('radio', { name: 'Drawing' }).click();
  await page.getByRole('textbox', { name: 'Board name' }).press('Enter');
  await ready(page);
  await expect(mode(page, 'Edit')).toBeChecked();
}

/** What is drawn is in the middle after a board was opened. It moves aside when the panel would cover it. */
async function clickShape(page: Page): Promise<void> {
  const isCovered = (await page.getByRole('complementary').count()) > 0;
  const { x, y, width, height } = (await surface(page).boundingBox())!;
  await page.mouse.click(isCovered ? x + width - 90 : x + width / 2, y + height / 2);
}

async function look(page: Page): Promise<void> {
  await mode(page, 'View').click();
  await expect(mode(page, 'View')).toBeChecked();
  await expect(page.getByTitle(/^Rectangle/)).toHaveCount(0);
}

interface Drawn {
  id: string;
  drawingId: string;
  version: string;
}
/** One board with one linked shape, made by an AI. */
async function drawnByAi(ai: Ai, name: string, elements: object[]): Promise<Drawn> {
  const board = await ai<{ id: string; drawingId: string; drawingVersion: string }>('save_board', {
    job: 'Vẽ bảng',
    name,
    type: 'drawing',
  });
  const { version } = await ai<{ version: string }>('save_drawing', {
    job: 'Vẽ bảng',
    id: board.drawingId,
    version: board.drawingVersion,
    elements,
  });
  return { ...board, version };
}
const CACHE = { id: 'cache', kind: 'box', words: 'Bộ nhớ đệm 🚀', linkTo: 'cpt_redis' };

test.describe('a board that is a drawing', () => {
  test('a shape becomes a concept with one click, and leads to it from then on', async ({
    page,
  }) => {
    await newDrawing(page, 'Hệ thống');
    await drawBox(page, X, 'Hàng đợi 🐢');
    await inBar(page, 'Create concept').click();
    await expect(titleInPanel(page)).toHaveValue('Hàng đợi 🐢');
    // The cursor is in the text already, and no key reaches the canvas.
    await expect(panelEditor(page)).toBeFocused();
    await page.keyboard.type('Rất dài');
    await expect(panelEditor(page)).toContainText('Rất dài');
    await waitUntilSaved(page);

    await look(page);
    await page.keyboard.press('Escape');
    await expect(panel(page)).toHaveCount(0);
    await page.reload();
    await ready(page);
    await expect(mode(page, 'View')).toBeChecked();
    // The place is remembered, so it is where it was.
    await page.mouse.click(X + 50, 395);
    await expect(titleInPanel(page)).toHaveValue('Hàng đợi 🐢');
    await expect(panelEditor(page)).toContainText('Rất dài');
  });

  test('a shape without a link stays an ordinary one', async ({ page }) => {
    await newDrawing(page, 'Plain');
    await drawBox(page, X, 'Only words');
    await expect(inBar(page, 'Create concept')).toBeVisible();
    await waitUntilSaved(page);
    await look(page);
    await page.mouse.click(X + 50, 395);
    await expect(panel(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/boards\/[\w-]+$/);
  });

  test('Ctrl+K links a question, and the undo of the canvas brings a link back', async ({
    page,
  }) => {
    await newDrawing(page, 'Links');
    await drawBox(page, X, 'Why');
    await page.keyboard.press('Control+k');
    await picker(page).fill('rate limiter');
    await page
      .getByRole('option', { name: /Question$/ })
      .first()
      .click();
    await expect(inBar(page, 'Change')).toBeVisible();
    const name = await bar(page).getByRole('button').first().innerText();
    await inBar(page, 'Remove link').click();
    await expect(inBar(page, 'Create concept')).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect(inBar(page, name)).toBeVisible();
    await inBar(page, name).click();
    await expect(panel(page, 'Question')).toContainText(name);

    // With nothing selected, it is the search of the app.
    await surface(page).click({ position: { x: 480, y: 700 } });
    await expect(bar(page)).toHaveCount(0);
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog').getByRole('combobox')).toBeFocused();
  });

  test('offers the concept that has the name already', async ({ page }) => {
    await newDrawing(page, 'Again');
    await drawBox(page, X, 'redis cluster');
    await inBar(page, 'Link to “Redis Cluster”').click();
    await expect(inBar(page, 'Redis Cluster')).toBeVisible();
  });

  test('says when what a shape leads to is gone, and leads there again after a restore', async ({
    page,
    server,
  }) => {
    const ai = await connectAi(server, 'ChatGPT');
    const made = await ai<{ results: { id: string }[] }>('save_concepts', {
      job: 'Vẽ bảng',
      concepts: [{ title: 'Tạm thời' }],
    });
    const conceptId = JSON.stringify(made).match(/cpt_[\w-]+/)![0];
    const { id } = await drawnByAi(ai, 'Gone', [{ ...CACHE, linkTo: conceptId }]);
    await ai('delete_records', { job: 'Xóa đi', records: [{ type: 'concept', id: conceptId }] });

    await visit(page, `/boards/${id}`);
    await ready(page);
    await mode(page, 'Edit').click();
    await expect(page.getByTitle(/^Rectangle/)).toBeVisible();
    await page.keyboard.press('Control+a');
    await expect(inBar(page, 'This concept no longer exists')).toBeVisible();

    const trash = await ai<{ entries: { entry: string }[] }>('list_trash', {});
    await ai('restore', { job: 'Lấy lại', entry: trash.entries[0]!.entry });
    await comeBack(page);
    await expect(inBar(page, 'Tạm thời')).toBeVisible();
  });

  test('a shape in a frame that has a link leads to where its own link says', async ({
    page,
    server,
  }) => {
    const ai = await connectAi(server, 'ChatGPT');
    const { id } = await drawnByAi(ai, 'Framed', [
      { id: 'around', kind: 'frame', words: 'Around', linkTo: 'cpt_redis-cluster' },
      { ...CACHE, inside: 'around' },
    ]);
    await visit(page, `/boards/${id}`);
    await ready(page);
    await clickShape(page);
    await expect(titleInPanel(page)).toHaveValue('Redis');
  });

  test('while the panel is open, a click on another shape shows what that one leads to', async ({
    page,
    server,
  }) => {
    const ai = await connectAi(server, 'ChatGPT');
    const { id } = await drawnByAi(ai, 'Side by side', [
      { ...CACHE, x: 0, y: 0, width: 200, height: 80 },
      { id: 'plain', kind: 'box', words: 'Plain', x: 0, y: 120, width: 200, height: 80 },
      {
        id: 'shards',
        kind: 'box',
        words: 'Shards',
        linkTo: 'cpt_redis-cluster',
        x: 0,
        y: 240,
        width: 200,
        height: 80,
      },
    ]);
    await visit(page, `/boards/${id}`);
    await ready(page);
    const { x, y, width, height } = (await surface(page).boundingBox())!;
    const middle = { x: x + width / 2, y: y + height / 2 };
    await page.mouse.click(middle.x, middle.y - 120);
    await expect(titleInPanel(page)).toHaveValue('Redis');
    // The canvas is much narrower now, and the shapes have moved aside.
    const right = async () => {
      const now = (await surface(page).boundingBox())!;
      return now.x + now.width - 90;
    };
    await expect.poll(right).toBeLessThan(middle.x);
    await page.mouse.click(await right(), middle.y);
    await expect(titleInPanel(page)).toHaveValue('Redis');
    await page.mouse.click(await right(), middle.y + 120);
    await expect(titleInPanel(page)).toHaveValue('Redis Cluster');
    // Moving the canvas opens nothing.
    await drag(page, { x: await right(), y: middle.y - 120 }, { x: x + 300, y: middle.y - 60 });
    await expect(titleInPanel(page)).toHaveValue('Redis Cluster');
  });

  test('two tabs can look, one can draw, and the other sees it', async ({ page, context }) => {
    await newDrawing(page, 'Two tabs');
    await drawBox(page, X, 'First');
    await waitUntilSaved(page);
    const other = await context.newPage();
    await other.goto(page.url());
    await ready(other);
    await mode(other, 'Edit').click();
    await expect(
      other.getByRole('dialog', { name: 'This drawing is being edited in another tab' }),
    ).toBeVisible();
    await expect(mode(other, 'View')).toBeChecked();

    await page.bringToFront();
    await page.keyboard.press('Control+k');
    await picker(page).fill('redis cluster');
    await page.getByRole('option', { name: /^Redis Cluster/ }).click();
    await waitUntilSaved(page);
    await other.bringToFront();
    // It shows the same place as the first tab, because that is remembered.
    await expect(async () => {
      await other.mouse.click(X + 50, 395);
      await expect(titleInPanel(other)).toHaveValue('Redis Cluster', { timeout: 1000 });
    }).toPass();

    await page.bringToFront();
    await look(page);
    await other.bringToFront();
    await mode(other, 'Edit').click();
    await expect(other.getByTitle(/^Rectangle/)).toBeVisible();
  });

  test('an image that was just pasted is kept when the user leaves at once', async ({ page }) => {
    await newDrawing(page, 'Image');
    await pasteImage(page);
    await sidebar(page).getByRole('link', { name: 'Questions', exact: true }).click();
    await expect(page).toHaveURL(/\/questions/);
    await waitUntilSaved(page);
    await page.goto('/boards');
    await page.getByRole('link', { name: 'Image' }).click();
    await ready(page);
    await mode(page, 'Edit').click();
    await expect(page.getByTitle(/^Rectangle/)).toBeVisible();
    await page.keyboard.press('Control+a');
    await expect(page.getByTitle('Crop image')).toBeVisible();
  });

  test('a drawing in the text of a concept opens above the board, which stays as it is', async ({
    page,
  }) => {
    await newDrawing(page, 'Below');
    await drawBox(page, X, 'On the board');
    await inBar(page, 'Create concept').click();
    await expect(panelEditor(page)).toBeFocused();
    await insertDrawing(page);
    await drawBox(page, 500, 'In the text');
    // Nothing leads anywhere from there.
    await expect(bar(page)).toHaveCount(1);
    await expect(documentCanvas(page).getByRole('toolbar', { name: 'Link' })).toHaveCount(0);
    await finish(page);
    await expect(
      panel(page).getByRole('button', { name: 'Open drawing: In the text' }),
    ).toBeVisible();
    await waitUntilSaved(page);
    await expect(inBar(page, 'On the board')).toBeVisible();
  });

  test('is found by its words, and by what its shapes lead to', async ({ page, server }) => {
    const ai = await connectAi(server, 'ChatGPT');
    const { id } = await drawnByAi(ai, 'Tìm thấy', [CACHE]);
    await visit(page, '/concepts/cpt_redis');
    const mentions = page.getByRole('region', { name: 'Mentioned in' });
    await mentions.getByRole('link', { name: 'Tìm thấy' }).click();
    await expect(page).toHaveURL(new RegExp(`/boards/${id}`));
    await ready(page);

    await page.keyboard.press('Control+k');
    await page.getByRole('dialog').getByRole('combobox').fill('bo nho dem');
    await expect(page.getByRole('option', { name: /Tìm thấy/ })).toBeVisible();
  });

  test('a copy has shapes of its own, and what was deleted comes back', async ({
    page,
    server,
  }) => {
    const ai = await connectAi(server, 'ChatGPT');
    const { id, drawingId } = await drawnByAi(ai, 'Bản gốc', [CACHE]);
    await visit(page, `/boards/${id}`);
    await ready(page);
    const act = async (name: string) => {
      await page.getByRole('button', { name: 'Board actions' }).click();
      await page.getByRole('menuitem', { name }).click();
    };
    await act('Duplicate');
    await expect(page).not.toHaveURL(new RegExp(id));
    await ready(page);
    await mode(page, 'Edit').click();
    await expect(page.getByTitle(/^Rectangle/)).toBeVisible();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await waitUntilSaved(page);
    const original = await ai<{ text: string }>('fetch', { id: drawingId });
    expect(original.text).toContain('Bộ nhớ đệm 🚀');

    await visit(page, `/boards/${id}`);
    await ready(page);
    await act('Delete');
    await expect(page).toHaveURL(/\/boards$/);
    await waitUntilSaved(page);
    await page.keyboard.press('Control+z');
    await page.getByRole('link', { name: 'Bản gốc', exact: true }).click();
    await ready(page);
    await clickShape(page);
    await expect(titleInPanel(page)).toHaveValue('Redis');
  });

  test('what an AI changes appears while the user looks at it', async ({ page, server }) => {
    const ai = await connectAi(server, 'ChatGPT');
    const { id, drawingId, version } = await drawnByAi(ai, 'Cùng nhau', [CACHE]);
    await visit(page, `/boards/${id}`);
    await ready(page);
    await ai('save_drawing', {
      job: 'Vẽ bảng',
      id: drawingId,
      version,
      elements: [{ id: 'cache', linkTo: 'cpt_redis-cluster' }],
    });
    await comeBack(page);
    await expect(async () => {
      await clickShape(page);
      await expect(titleInPanel(page)).toHaveValue('Redis Cluster', { timeout: 1000 });
    }).toPass();
    const told = await ai<{ text: string }>('fetch', { id });
    expect(told.text).toContain('"linkTo":"cpt_redis-cluster"');
    expect(told.text).toContain('Redis Cluster');
  });
});
