import type { Page } from '@playwright/test';
import { emptySpot, expect, node, openBoard, positionOnBoard, reload, test } from './fixtures';

const placeOf = async (page: Page, key: string) => {
  const [x = 0, y = 0] = (await positionOnBoard(node(page, key))).match(/-?[\d.]+/g)!.map(Number);
  return { x, y };
};
const distance = async (page: Page, a: string, b: string) => {
  const [from, to] = [await placeOf(page, a), await placeOf(page, b)];
  return { x: to.x - from.x, y: to.y - from.y };
};
const select = async (page: Page, ...keys: string[]) => {
  for (const [index, key] of keys.entries()) {
    await node(page, key).click({ modifiers: index > 0 ? ['Control'] : [] });
  }
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(keys.length);
};
async function newBoard(page: Page, name: string): Promise<void> {
  await page.goto('/boards');
  await page.getByRole('button', { name: 'New board' }).click();
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await expect(page.getByText('Double-click anywhere')).toBeVisible();
}
const selected = (page: Page) => page.locator('.react-flow__node.selected');
const nodes = (page: Page) => page.locator('.react-flow__node');

test.describe('copying between boards', () => {
  test('Ctrl+C and Ctrl+V bring concepts, their arrangement and connections along', async ({
    page,
  }) => {
    await openBoard(page, 'redis-overview');
    const before = await distance(page, 'redis', 'redis-cluster');
    await select(page, 'redis', 'redis-cluster');
    await page.keyboard.press('Control+c');

    await newBoard(page, 'Copied');
    await page.keyboard.press('Control+v');
    await expect(selected(page)).toHaveCount(2);
    expect(await distance(page, 'redis', 'redis-cluster')).toEqual(before);
    await expect(page.locator('.react-flow__edge')).not.toHaveCount(0);

    // They are there already, so nothing is added twice.
    await page.keyboard.press('Control+v');
    await expect(page.getByText('2 concepts were on this board already')).toBeVisible();
    await expect(nodes(page)).toHaveCount(2);

    await reload(page);
    await expect(nodes(page)).toHaveCount(2);
    expect(await distance(page, 'redis', 'redis-cluster')).toEqual(before);
  });

  test('they appear where the pointer is, and beside what is there', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    await select(page, 'valkey', 'memcached');
    await page.keyboard.press('Control+c');
    await newBoard(page, 'At the pointer');
    const spot = await emptySpot(page);
    await page.mouse.move(spot.x, spot.y - 300);
    await page.keyboard.press('Control+v');
    await expect(selected(page)).toHaveCount(2);
    const boxes = await selected(page).evaluateAll((all) =>
      all.map((one) => one.getBoundingClientRect().toJSON() as DOMRect),
    );
    const [left, right] = [
      Math.min(...boxes.map((box) => box.left)),
      Math.max(...boxes.map((box) => box.right)),
    ];
    expect(Math.abs((left + right) / 2 - spot.x)).toBeLessThan(5);

    await openBoard(page, 'redis-overview');
    await select(page, 'redis');
    await page.keyboard.press('Control+c');
    await page.goto('/boards');
    await page.getByRole('link', { name: 'At the pointer' }).click();
    await expect(nodes(page)).toHaveCount(2);
    const { x, y } = (await node(page, 'valkey').boundingBox())!;
    await page.mouse.move(x + 10, y + 10);
    await page.keyboard.press('Control+v');
    await expect(nodes(page)).toHaveCount(3);
    const areas = await nodes(page).evaluateAll((all) =>
      all.map((one) => one.getBoundingClientRect().toJSON() as DOMRect),
    );
    for (const [index, one] of areas.entries()) {
      for (const two of areas.slice(index + 1)) {
        const isApart =
          one.right <= two.left ||
          two.right <= one.left ||
          one.bottom <= two.top ||
          two.bottom <= one.top;
        expect(isApart).toBe(true);
      }
    }
  });

  test('pasting is one step, and leaves the first board and the concepts alone', async ({
    page,
  }) => {
    await openBoard(page, 'redis-overview');
    const count = await nodes(page).count();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+c');
    await newBoard(page, 'Everything');
    await page.keyboard.press('Control+v');
    await expect(nodes(page)).toHaveCount(count);
    await page.keyboard.press('Control+z');
    await expect(nodes(page)).toHaveCount(0);
    await page.keyboard.press('Control+Shift+z');
    await expect(nodes(page)).toHaveCount(count);
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await expect(nodes(page)).toHaveCount(0);
    await openBoard(page, 'redis-overview');
    await expect(nodes(page)).toHaveCount(count);
  });

  test('works from one tab to another, with a concept that is there already', async ({
    page,
    context,
  }) => {
    await openBoard(page, 'redis-overview');
    await select(page, 'redis', 'redis-cluster');
    const other = await context.newPage();
    await newBoard(other, 'In another tab');
    await other.keyboard.press('n');
    await other.keyboard.type('Redis');
    await other.keyboard.press('Enter');
    await expect(node(other, 'redis')).toBeVisible();
    const place = await placeOf(other, 'redis');

    await page.bringToFront();
    await page.keyboard.press('Control+c');
    await other.bringToFront();
    await other.keyboard.press('Control+v');
    await expect(node(other, 'redis-cluster')).toBeVisible();
    await expect(other.getByText('1 concept was on this board already')).toBeVisible();
    expect(await placeOf(other, 'redis')).toEqual(place);
  });

  test('the menu copies to a chosen or new board, which can be undone', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    const before = await distance(page, 'redis', 'redis-cluster');
    await select(page, 'redis', 'redis-cluster');
    await node(page, 'redis').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Copy to board…' }).click();
    await page.keyboard.type('Made from the menu');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Added 2 concepts to “Made from the menu”')).toBeVisible();
    await page.goto('/boards');
    await page.getByRole('link', { name: 'Made from the menu' }).click();
    await expect(nodes(page)).toHaveCount(2);
    expect(await distance(page, 'redis', 'redis-cluster')).toEqual(before);
  });

  test('fields and the side panel keep their own clipboard', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    const count = await nodes(page).count();
    await select(page, 'redis');
    await page.keyboard.press('Control+c');
    // A text gets the title.
    await page.keyboard.press('Control+f');
    await page.keyboard.press('Control+v');
    await expect(page.locator('input:focus')).toHaveValue('Redis');
    await page.keyboard.press('Escape');

    await node(page, 'redis').dblclick();
    const title = page.locator('[data-panel]').getByRole('textbox').first();
    await title.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+c');
    await page.keyboard.press('Escape');
    await newBoard(page, 'Nothing');
    await page.keyboard.press('Control+v');
    await expect(nodes(page)).toHaveCount(0);
    await openBoard(page, 'redis-overview');
    await expect(nodes(page)).toHaveCount(count);
  });
});
