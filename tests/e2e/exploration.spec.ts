import type { Page } from '@playwright/test';
import { centerOf, drag, expect, panel, positionOnBoard, reload, test } from './fixtures';

const node = (page: Page, concept: string) => page.getByTestId(`node-cpt_${concept}`);
const nodes = (page: Page) => page.locator('.react-flow__node');
const action = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Concept actions' }).click();
  await page.getByRole('menuitem', { name }).click();
};

test.describe('exploration', () => {
  test('expanding keeps everything in place, and going back restores the picture', async ({
    page,
  }) => {
    await page.goto('/explore/cpt_rate-limiter');
    const neighbor = node(page, 'design-ticketmaster');
    await expect(neighbor).toBeVisible();
    const before = await positionOnBoard(neighbor);
    const count = await nodes(page).count();

    await node(page, 'load-balancer')
      .getByTitle(/Show \d+ more/)
      .click();
    await expect(node(page, 'q-slow-service')).toBeVisible();
    expect(await positionOnBoard(neighbor)).toBe(before);
    const expanded = await nodes(page).count();
    expect(expanded).toBeGreaterThan(count);

    await node(page, 'design-ticketmaster').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Explore from here' }).click();
    await expect(page.getByRole('heading', { name: 'Design Ticketmaster' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Rate limiter' })).toBeVisible();
    await expect(nodes(page)).toHaveCount(expanded);
    expect(await positionOnBoard(neighbor)).toBe(before);

    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(nodes(page)).toHaveCount(count);
  });

  test('undo takes back what was done to the picture, before anything that is not on the screen', async ({
    page,
  }) => {
    await page.goto('/concepts/cpt_rate-limiter');
    await page.getByRole('textbox', { name: 'Name' }).fill('Rate limits');
    await page.keyboard.press('Enter');
    await action(page, 'Explore');
    const target = node(page, 'load-balancer');
    await expect(target).toBeVisible();

    const before = await positionOnBoard(target);
    const start = await centerOf(target);
    await drag(page, start, { x: start.x + 30, y: start.y + 50 });
    const moved = await positionOnBoard(target);
    expect(moved).not.toBe(before);
    await page.keyboard.press('Delete');
    await expect(target).toHaveCount(0);

    await page.keyboard.press('Control+z');
    await expect(page.getByText('Undone: hide concept')).toBeVisible();
    await expect.poll(() => positionOnBoard(target)).toBe(moved);
    await page.keyboard.press('Control+z');
    await expect.poll(() => positionOnBoard(target)).toBe(before);
    await page.keyboard.press('Control+Shift+z');
    await expect.poll(() => positionOnBoard(target)).toBe(moved);
    await page.keyboard.press('Control+z');
    await expect.poll(() => positionOnBoard(target)).toBe(before);

    // What comes next was done elsewhere, and the message says so.
    await page.keyboard.press('Control+z');
    await expect(page.getByText(/^Undone: /)).toHaveText('Undone: rename concept');
  });

  test('keys in the side panel do not change the exploration', async ({ page }) => {
    await page.goto('/explore/cpt_rate-limiter');
    const target = node(page, 'load-balancer');
    await target.dblclick();
    await expect(panel(page)).toBeVisible();
    await panel(page).getByRole('button', { name: 'Lines 2' }).click();
    await page.keyboard.press('Delete');
    await expect(target).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toHaveCount(0);
  });

  test('direction and kind of line narrow the view and survive a reload', async ({ page }) => {
    await page.goto('/explore/cpt_rate-limiter');
    const question = node(page, 'q-rate-limit-many');
    await expect(question).toBeVisible();
    await page.getByRole('radio', { name: 'Outgoing' }).click();
    // The question asks about it: that line points inwards.
    await expect(question).toHaveCount(0);
    await page.getByRole('radio', { name: 'Incoming' }).click();
    await expect(question).toBeVisible();
    await page.getByRole('radio', { name: 'All' }).click();

    await page.getByRole('button', { name: 'Filter by kind' }).click();
    await page.getByRole('checkbox', { name: 'asks about' }).click();
    await expect(nodes(page)).toHaveCount(2);
    await reload(page);
    await expect(nodes(page)).toHaveCount(2);
  });

  test('words of his own on a line narrow the view like a kind', async ({ page }) => {
    await page.goto('/concepts/cpt_rate-limiter');
    const row = page.getByRole('listitem').filter({
      has: page.getByRole('link', { name: 'Load balancer', exact: true }),
    });
    await row.hover();
    await row.getByRole('button', { name: 'Change line' }).click();
    await page.getByRole('menuitem', { name: 'Words of your own…' }).click();
    await page.getByLabel('Words on the line').fill('Giới hạn, v1.2 & more 🙂');
    await page.keyboard.press('Enter');
    await expect(row).toContainText('Giới hạn');

    await action(page, 'Explore');
    const all = await nodes(page).count();
    await page.getByRole('button', { name: 'Filter by kind' }).click();
    await page.getByRole('checkbox', { name: 'Giới hạn, v1.2 & more 🙂' }).click();
    await expect(nodes(page)).toHaveCount(2);
    await expect(node(page, 'load-balancer')).toBeVisible();
    await reload(page);
    await expect(nodes(page)).toHaveCount(2);

    // Together with a kind there is more to see, and one click shows everything again.
    await page.getByRole('button', { name: 'Kind: Giới hạn, v1.2 & more 🙂', exact: true }).click();
    await page.getByRole('checkbox', { name: 'asks about' }).click();
    await expect.poll(() => nodes(page).count()).toBeGreaterThan(2);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Clear kind filter' }).click();
    await expect.poll(() => nodes(page).count()).toBeGreaterThanOrEqual(all);
  });
});
