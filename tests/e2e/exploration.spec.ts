import { expect, node, openBoard, positionOnBoard, reload, test } from './fixtures';

test.describe('exploration', () => {
  test('finds related concepts across all boards and returns to the untouched board', async ({
    page,
  }) => {
    await openBoard(page, 'redis-in-practice');
    const before = await positionOnBoard(node(page, 'rate-limiting'));
    // Not on this board, but on others.
    await expect(node(page, 'leaky-bucket')).toHaveCount(0);
    await node(page, 'rate-limiting').click();
    await page.keyboard.press('e');

    await expect(page.getByRole('heading', { name: 'Rate Limiting' })).toBeVisible();
    for (const key of ['token-bucket', 'sliding-window', 'leaky-bucket', 'api-gateway']) {
      await expect(node(page, key)).toBeVisible();
    }
    await expect(node(page, 'redis')).toHaveCount(0);
    await page.getByRole('button', { name: 'More: Steps' }).click();
    await expect(node(page, 'redis')).toBeVisible();

    await page.getByRole('link', { name: 'Redis in Practice' }).first().click();
    await expect(page.getByLabel('Board name')).toHaveValue('Redis in Practice');
    await expect(node(page, 'redis')).toBeVisible();
    expect(await positionOnBoard(node(page, 'rate-limiting'))).toBe(before);
  });

  test('expanding keeps everything in place, and going back restores the picture', async ({
    page,
  }) => {
    await page.goto('/explore/cpt_rate-limiting');
    const neighbor = node(page, 'circuit-breaker');
    await expect(neighbor).toBeVisible();
    const before = await positionOnBoard(neighbor);
    const count = await page.locator('.react-flow__node').count();

    await node(page, 'token-bucket')
      .getByTitle(/Show \d+ more/)
      .click();
    await expect(node(page, 'redis-lua-scripting')).toBeVisible();
    expect(await positionOnBoard(neighbor)).toBe(before);
    const expanded = await page.locator('.react-flow__node').count();
    expect(expanded).toBeGreaterThan(count);

    await node(page, 'token-bucket').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Explore from here' }).click();
    await expect(page.getByRole('heading', { name: 'Token Bucket' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Rate Limiting' })).toBeVisible();
    await expect(page.locator('.react-flow__node')).toHaveCount(expanded);
    expect(await positionOnBoard(neighbor)).toBe(before);

    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.locator('.react-flow__node')).toHaveCount(count);
  });

  test('direction and kind of connection narrow the view and survive a reload', async ({
    page,
  }) => {
    await page.goto('/explore/cpt_rate-limiting');
    const nodes = page.locator('.react-flow__node');
    await expect(node(page, 'token-bucket')).toBeVisible();
    const all = await nodes.count();
    await page.getByRole('radio', { name: 'Outgoing' }).click();
    // Token Bucket implements Rate Limiting: that connection points inwards.
    await expect(node(page, 'token-bucket')).toHaveCount(0);
    await page.getByRole('radio', { name: 'Incoming' }).click();
    await expect(node(page, 'token-bucket')).toBeVisible();

    await page.getByRole('button', { name: 'Filter by kind' }).click();
    await page.getByRole('checkbox', { name: 'implements' }).click();
    await expect(node(page, 'token-bucket')).toBeVisible();
    await expect.poll(() => nodes.count()).toBeLessThan(all);
    const narrowed = await nodes.count();
    await reload(page);
    await expect(nodes).toHaveCount(narrowed);
  });

  test('an exploration can be kept as a new board', async ({ page }) => {
    await page.goto('/explore/cpt_consistent-hashing');
    await expect(node(page, 'consistent-hashing')).toBeVisible();
    const count = await page.locator('.react-flow__node').count();
    await page.getByRole('button', { name: 'Save as board' }).click();
    await page.getByRole('menuitem', { name: 'New board, arranged like this' }).click();
    await expect(page).toHaveURL(/\/boards\//);
    await expect(page.locator('.react-flow__node')).toHaveCount(count);
    await reload(page);
    await expect(page.locator('.react-flow__node')).toHaveCount(count);
  });
});
