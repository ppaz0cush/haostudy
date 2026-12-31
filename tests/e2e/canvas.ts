import type { Locator, Page } from '@playwright/test';
import { sceneOf } from '../../server/testing/scene.ts';
import { drag, expect } from './fixtures';

export const canvas = (page: Page) => page.getByRole('dialog', { name: 'Drawing', exact: true });
export const picture = (scope: Page | Locator) => scope.locator('.doc-drawing img');
export const widthOf = (image: Locator) =>
  image.evaluate((element) => (element as HTMLImageElement).naturalWidth);

export async function openEditor(page: Page, concept = 'redis-functions'): Promise<Locator> {
  await page.goto(`/concepts/cpt_${concept}`);
  const editor = page.locator('.bn-editor');
  await editor.click();
  return editor;
}

export async function waitForCanvas(page: Page): Promise<void> {
  await expect(canvas(page).locator('canvas.interactive')).toBeVisible();
  await expect(page.locator('.excalidraw .LoadingMessage')).toHaveCount(0);
}

/** What is used here of BlockNote's editor. */
interface TextEditor {
  getTextCursorPosition: () => {
    block: { id: string; content?: unknown[] };
    nextBlock: { id: string } | undefined;
  };
  updateBlock: (id: string, change: object) => void;
  insertBlocks: (blocks: object[], id: string, placement: 'after') => { id: string }[];
  setTextCursorPosition: (id: string, placement: 'start') => void;
}

/**
 * Puts an empty drawing at the cursor. No menu offers a drawing without a diagram any more, but texts from before
 * have them, and everything about them has to work.
 */
export async function addDrawing(page: Page): Promise<Locator> {
  const id = `drw_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const at = new Date().toISOString();
  const content = { ...sceneOf([]), scene: null };
  const value = {
    id,
    content: JSON.stringify(content),
    preview: null,
    conflicts: '[]',
    plainText: '',
    createdAt: at,
    updatedAt: at,
  };
  await page.evaluate(async (drawing) => {
    const ask = async (path: string, body?: object) => {
      const response = await fetch(`/api/v1${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : null,
      });
      if (!response.ok) throw new Error(await response.text());
      return (await response.json()) as { id: string };
    };
    const changes = [{ table: 'drawings', id: drawing.id, value: drawing }];
    const store = async (attempts: number): Promise<void> => {
      const { id: workspace, ...since } = await ask('/workspace');
      const batch = crypto.randomUUID();
      try {
        await ask(`/workspaces/${workspace}/changes`, { since, batch, changes });
      } catch (error) {
        // The app itself has saved something in between.
        if (attempts <= 1 || !String(error).includes('"behind"')) throw error;
        await store(attempts - 1);
      }
    };
    await store(5);

    const { editor: tiptap } = document.querySelector('.bn-editor') as unknown as {
      editor: { schema: { cached: { blockNoteEditor: TextEditor } } };
    };
    const editor = tiptap.schema.cached.blockNoteEditor;
    const { block, nextBlock } = editor.getTextCursorPosition();
    const added = { type: 'drawing', props: { drawingId: drawing.id } };
    let last = block.id;
    if (block.content?.length === 0) editor.updateBlock(last, added);
    else last = editor.insertBlocks([added], last, 'after')[0]!.id;
    const next = nextBlock ?? editor.insertBlocks([{ type: 'paragraph' }], last, 'after')[0]!;
    editor.setTextCursorPosition(next.id, 'start');
  }, value);
  const added = page.locator(`[data-picture-of="${id}"]`);
  await expect(added).toBeVisible();
  return added;
}

export async function openNewDrawing(page: Page): Promise<void> {
  // Without the mouse, which would take the cursor out of the text.
  await (await addDrawing(page)).dispatchEvent('click');
}

export async function insertDrawing(page: Page): Promise<void> {
  await openNewDrawing(page);
  await waitForCanvas(page);
}

export async function drawBox(page: Page, x: number, text: string): Promise<void> {
  // A canvas that has just appeared does not listen to the keys yet. The last one is on top.
  await expect(async () => {
    await page.keyboard.press('r');
    await expect(page.getByTestId('toolbar-rectangle').last()).toBeChecked({ timeout: 300 });
  }).toPass();
  await drag(page, { x, y: 350 }, { x: x + 180, y: 440 });
  await page.keyboard.press('Enter');
  await page.keyboard.type(text);
  await page.keyboard.press('Escape');
}

export async function pasteImage(page: Page): Promise<void> {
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

export async function finish(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(canvas(page)).toHaveCount(0);
  // What was focused before gets the focus back a moment later.
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
}

export const open = (page: Page, text: string) =>
  page.getByRole('button', { name: `Open drawing: ${text}` });
