import type { Page } from '@playwright/test';
import { expect, reload, test } from './fixtures';

const header = (page: Page, name: string) =>
  page.getByRole('columnheader').filter({ has: page.getByRole('button', { name, exact: true }) });

async function edges(page: Page, name: string) {
  const { x, width, y, height } = (await header(page, name).boundingBox())!;
  return { left: x, right: x + width, width, middle: y + height / 2 };
}

/** Moves the right border of a column, and expects it below the pointer before and after it is released. */
async function drag(page: Page, name: string, distance: number): Promise<void> {
  const { left, right, middle } = await edges(page, name);
  const expectBelowPointer = async () => {
    const now = await edges(page, name);
    expect(Math.abs(now.right - right - distance)).toBeLessThanOrEqual(1);
    expect(Math.abs(now.left - left)).toBeLessThanOrEqual(1);
  };
  await page.mouse.move(right, middle);
  await page.mouse.down();
  await page.mouse.move(right + distance / 2, middle);
  await page.mouse.move(right + distance, middle);
  await expectBelowPointer();
  await page.mouse.up();
  await expectBelowPointer();
}

test.describe('the width of columns', () => {
  // Wide enough for all columns, so that some of them take the space that is left over.
  test.use({ viewport: { width: 1920, height: 900 } });

  test('follows the pointer, stays after a reload, and can be reset', async ({ page }) => {
    await page.goto('/folders/fol_everything');
    const { width: original } = await edges(page, 'Name');
    await drag(page, 'Topics', 80);
    await drag(page, 'Topics', -60);
    await drag(page, 'Name', -200);
    await drag(page, 'Name', 50);
    const { width } = await edges(page, 'Name');
    const cell = page.getByRole('row').nth(1).locator('[data-column=title]');
    expect((await cell.boundingBox())!.width).toBeCloseTo(width, 0);

    await reload(page);
    await expect.poll(async () => (await edges(page, 'Name')).width).toBeCloseTo(width, 0);

    for (const name of ['Topics', 'Name']) {
      await header(page, name).click({ button: 'right' });
      await page.getByRole('menuitem', { name: 'Reset width' }).click();
    }
    await expect.poll(async () => (await edges(page, 'Name')).width).toBeCloseTo(original, 0);
  });

  test('follows the pointer where several columns share the space', async ({ page }) => {
    await page.goto('/folders/fol_everything');
    await drag(page, 'Name', -80);
    await drag(page, 'Name', 40);
    await drag(page, 'Priority', 40);
    await drag(page, 'Topics', 60);
  });

  test('stays when its border is only clicked', async ({ page }) => {
    await page.goto('/folders/fol_everything');
    const { right, middle, width } = await edges(page, 'Name');
    await page.mouse.click(right, middle);
    expect((await edges(page, 'Name')).width).toBe(width);
    await header(page, 'Name').click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: 'Reset width' })).toBeDisabled();
  });
});
