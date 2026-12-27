import type { Locator, Page } from '@playwright/test';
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

export async function insertDrawing(page: Page): Promise<void> {
  await page.keyboard.type('/whiteboard');
  await expect(page.getByRole('option', { name: /Drawing/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await waitForCanvas(page);
}

export async function drawBox(page: Page, x: number, text: string): Promise<void> {
  await page.keyboard.press('r');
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
