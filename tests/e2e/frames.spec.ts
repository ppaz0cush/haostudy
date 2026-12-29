import type { Locator, Page } from '@playwright/test';
import {
  centerOf,
  drag,
  expect,
  nodeNamed,
  positionOnBoard,
  reload,
  test,
  waitUntilSaved,
} from './fixtures';

const frameNamed = (page: Page, title: string): Locator =>
  page.getByRole('group', { name: `Frame ${title}`, exact: true });
const titleOf = (page: Page, title: string): Locator => frameNamed(page, title).getByTitle(title);
const placeOf = async (locator: Locator) => (await locator.boundingBox())!;

/** Boards have a grid to which things snap, so distances are only compared with what was moved along. */
const between = async (page: Page, title: string, name: string) => {
  const [frame, { x, y }] = [
    await placeOf(frameNamed(page, title)),
    await centerOf(nodeNamed(page, name)),
  ];
  return [Math.round(x - frame.x), Math.round(y - frame.y)];
};

const by = ({ x, y }: { x: number; y: number }, right: number, down: number) => ({
  x: x + right,
  y: y + down,
});

/** A new board with concepts whose middles are at these places on the screen. */
async function startBoard(page: Page, concepts: Record<string, [number, number]>): Promise<void> {
  await page.goto('/boards');
  await page.getByRole('button', { name: 'New board' }).click();
  await page.getByRole('textbox', { name: 'Board name' }).fill('Frames');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Double-click anywhere')).toBeVisible();
  for (const [title, [x, y]] of Object.entries(concepts)) {
    await page.mouse.dblclick(x, y);
    await page.keyboard.type(title);
    await page.keyboard.press('Enter');
    await expect(nodeNamed(page, title)).toBeVisible();
  }
  await page.keyboard.press('Escape');
}

/** Draws a frame with its corner at a place and gives it a title. It is 480 wide and 320 high. */
async function addFrame(page: Page, at: [number, number], title: string): Promise<void> {
  await page.mouse.click(...at, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Add frame here' }).click();
  await expect(page.getByRole('textbox', { name: 'Frame title' })).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(frameNamed(page, title)).toBeVisible();
}

const [LEFT, TOP] = [400, 250];
const IN_FRAME: [number, number] = [520, 350];
const ALSO_IN_FRAME: [number, number] = [700, 450];

test.describe('frames on a board', () => {
  test('group what is inside, move with it and are still there after a reload', async ({
    page,
  }) => {
    await startBoard(page, {
      'Bộ nhớ đệm': IN_FRAME,
      Inside: ALSO_IN_FRAME,
      Outside: [1150, 300],
    });
    await addFrame(page, [LEFT, TOP], 'Trong bộ nhớ 🧠');
    const outside = await positionOnBoard(nodeNamed(page, 'Outside'));
    const distances = () =>
      Promise.all(['Bộ nhớ đệm', 'Inside'].map((name) => between(page, 'Trong bộ nhớ 🧠', name)));
    const before = await distances();
    const { x: start } = await centerOf(nodeNamed(page, 'Inside'));

    const title = await centerOf(titleOf(page, 'Trong bộ nhớ 🧠'));
    await drag(page, title, by(title, 100, 160));
    expect(Math.abs((await centerOf(nodeNamed(page, 'Inside'))).x - start - 100)).toBeLessThan(9);
    expect(await distances()).toEqual(before);
    expect(await positionOnBoard(nodeNamed(page, 'Outside'))).toBe(outside);

    const places = () =>
      Promise.all(
        [
          frameNamed(page, 'Trong bộ nhớ 🧠'),
          ...['Bộ nhớ đệm', 'Inside', 'Outside'].map((name) => nodeNamed(page, name)),
        ].map(positionOnBoard),
      );
    const moved = await places();
    await reload(page);
    await expect(frameNamed(page, 'Trong bộ nhớ 🧠')).toBeVisible();
    expect(await places()).toEqual(moved);
  });

  test('one move is one step to undo', async ({ page }) => {
    await startBoard(page, { Inside: IN_FRAME });
    await addFrame(page, [LEFT, TOP], 'Group');
    const [frame, node] = [frameNamed(page, 'Group'), nodeNamed(page, 'Inside')];
    const before = [await positionOnBoard(frame), await positionOnBoard(node)];
    const title = await centerOf(titleOf(page, 'Group'));
    await drag(page, title, by(title, 200, 100));
    expect(await positionOnBoard(node)).not.toBe(before[1]);
    await page.keyboard.press('Control+z');
    await expect.poll(() => positionOnBoard(node)).toBe(before[1]);
    expect(await positionOnBoard(frame)).toBe(before[0]);
  });

  test('concepts join by being dropped inside, and leave by being dragged out', async ({
    page,
  }) => {
    await startBoard(page, { Joins: [1150, 300], Leaves: IN_FRAME });
    await addFrame(page, [LEFT, TOP], 'Group');
    await drag(page, await centerOf(nodeNamed(page, 'Joins')), { x: 750, y: 480 });
    await drag(page, await centerOf(nodeNamed(page, 'Leaves')), { x: 1150, y: 700 });
    const joined = await centerOf(nodeNamed(page, 'Joins'));
    const left = await positionOnBoard(nodeNamed(page, 'Leaves'));
    const distance = await between(page, 'Group', 'Joins');
    // It is where it was dropped: joining does not make it jump. The last step of a quick drag is not followed.
    expect(Math.hypot(joined.x - 750, joined.y - 480)).toBeLessThan(60);

    const title = await centerOf(titleOf(page, 'Group'));
    await drag(page, title, by(title, 0, 120));
    expect((await centerOf(nodeNamed(page, 'Joins'))).y).toBeGreaterThan(joined.y + 100);
    expect(await between(page, 'Group', 'Joins')).toEqual(distance);
    expect(await positionOnBoard(nodeNamed(page, 'Leaves'))).toBe(left);
  });

  test('what is inside after another size belongs to it, and nothing moves', async ({ page }) => {
    await startBoard(page, { Inside: IN_FRAME, Beside: [1000, 350] });
    await addFrame(page, [LEFT, TOP], 'Group');
    const before = await positionOnBoard(nodeNamed(page, 'Beside'));
    const inside = await centerOf(nodeNamed(page, 'Inside'));
    // By its right border, and then by its upper left corner, from which React Flow counts.
    await drag(page, { x: LEFT + 480, y: TOP + 200 }, { x: 1150, y: TOP + 200 });
    await drag(page, { x: LEFT, y: TOP }, { x: LEFT - 60, y: TOP - 60 });
    expect(await positionOnBoard(nodeNamed(page, 'Beside'))).toBe(before);
    expect(await centerOf(nodeNamed(page, 'Inside'))).toEqual(inside);
    const box = await placeOf(frameNamed(page, 'Group'));
    expect(Math.abs(box.x - (LEFT - 60))).toBeLessThan(6);
    expect(Math.abs(box.x + box.width - 1150)).toBeLessThan(6);

    await titleOf(page, 'Group').click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: /Select what is in it/ })).toContainText(
      '2 concepts',
    );
  });

  test('inside, everything works as on the empty canvas', async ({ page }) => {
    await startBoard(page, { Inside: IN_FRAME, Other: ALSO_IN_FRAME });
    await addFrame(page, [LEFT, TOP], 'Group');
    await page.keyboard.press('Escape');
    await page.mouse.dblclick(620, 520);
    await page.keyboard.type('Added inside');
    await page.keyboard.press('Enter');
    await expect(nodeNamed(page, 'Added inside')).toBeVisible();

    // A rectangle that begins in the frame selects what it touches, and not the frame.
    await page.keyboard.press('Escape');
    await page.keyboard.press('v');
    const selected = page.locator('.react-flow__node.selected');
    await drag(page, { x: 440, y: 300 }, { x: 600, y: 390 });
    await expect(selected).toHaveCount(1);
    await expect(selected).toContainText('Inside');
    // Around all of it, the frame is selected as well.
    await page.keyboard.press('Escape');
    await drag(page, { x: 350, y: 200 }, { x: 950, y: 620 });
    await expect(selected).toHaveCount(4);
  });

  test('a selection gets a frame with one key, which is named, colored and removed', async ({
    page,
  }) => {
    await startBoard(page, { First: IN_FRAME, Second: ALSO_IN_FRAME });
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Shift+F');
    await expect(page.getByRole('textbox', { name: 'Frame title' })).toBeFocused();
    await page.keyboard.type('Both');
    await page.keyboard.press('Enter');
    const frame = frameNamed(page, 'Both');
    await titleOf(page, 'Both').click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: /Select what is in it/ })).toContainText('2');
    await page.getByRole('menuitem', { name: 'Background' }).click();
    await page.getByRole('menuitem', { name: 'Green' }).click();
    await expect(frame).toHaveAttribute('data-tone', 'green');

    await titleOf(page, 'Both').dblclick();
    await page.keyboard.type('Renamed');
    await page.keyboard.press('Enter');
    await expect(frameNamed(page, 'Renamed')).toBeVisible();

    const before = await positionOnBoard(nodeNamed(page, 'First'));
    await titleOf(page, 'Renamed').click();
    await page.keyboard.press('Delete');
    await expect(frameNamed(page, 'Renamed')).toHaveCount(0);
    expect(await positionOnBoard(nodeNamed(page, 'First'))).toBe(before);

    // It is in the trash with its title, and comes back around its concepts.
    await waitUntilSaved(page);
    const board = page.url();
    await page.goto('/trash');
    await expect(page.getByText('“Renamed”')).toBeVisible();
    await page
      .getByRole('button', { name: /Restore/ })
      .first()
      .click();
    await expect(page.getByRole('button', { name: /Restore/ })).toHaveCount(0);
    await waitUntilSaved(page);
    await page.goto(board);
    await titleOf(page, 'Renamed').click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: /Select what is in it/ })).toContainText('2');
  });

  test('the menu of a concept puts it into a frame and takes it out', async ({ page }) => {
    await startBoard(page, { Far: [1150, 700] });
    await addFrame(page, [LEFT, TOP], 'Group');
    const node = nodeNamed(page, 'Far');
    const isInside = async () => {
      const [frame, { x, y }] = [await placeOf(frameNamed(page, 'Group')), await centerOf(node)];
      return x > frame.x && x < frame.x + frame.width && y > frame.y && y < frame.y + frame.height;
    };
    const choose = async (name: string) => {
      await node.click({ button: 'right' });
      await page.getByRole('menuitem', { name: 'Frame' }).click();
      await page.getByRole('menuitem', { name }).click();
    };
    await choose('Group');
    await expect.poll(isInside).toBe(true);
    await choose('Take out of frame');
    await expect.poll(isInside).toBe(false);
  });

  test('arrow keys move a frame with its concepts, and a concept in it on its own', async ({
    page,
  }) => {
    await startBoard(page, { Inside: IN_FRAME });
    await addFrame(page, [LEFT, TOP], 'Group');
    const node = nodeNamed(page, 'Inside');
    const start = await centerOf(node);
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(async () => (await centerOf(node)).x).toBeCloseTo(start.x + 40, 0);
    await node.click();
    await page.keyboard.press('Shift+ArrowDown');
    await expect.poll(async () => (await centerOf(node)).y).toBeCloseTo(start.y + 40, 0);
    expect((await centerOf(node)).x).toBeCloseTo(start.x + 40, 0);
  });

  test('"Arrange all" keeps everybody in his frame', async ({ page }) => {
    await startBoard(page, {
      First: IN_FRAME,
      Next: ALSO_IN_FRAME,
      Loose: [1000, 500],
      Another: [1010, 560],
    });
    await addFrame(page, [LEFT, TOP], 'Group');
    const loose = async () => [
      await placeOf(nodeNamed(page, 'Loose')),
      await placeOf(nodeNamed(page, 'Another')),
    ];
    await page.getByRole('button', { name: 'Arrange' }).click();
    await page.getByRole('menuitem', { name: /In layers/ }).click();
    await expect
      .poll(async () => {
        const [a, b] = await loose();
        // Unconnected ones stand side by side in layers.
        return Math.abs(a!.y - b!.y) < 2;
      })
      .toBe(true);
    // The view moves to show everything.
    await page.waitForTimeout(400);
    await titleOf(page, 'Group').click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: /Select what is in it/ })).toContainText('2');
  });

  test('a copy of the board has its own frames', async ({ page }) => {
    await startBoard(page, { Inside: IN_FRAME });
    await addFrame(page, [LEFT, TOP], 'Group');
    const original = page.url();
    await page.getByRole('button', { name: 'Board actions' }).click();
    await page.getByRole('menuitem', { name: 'Duplicate board' }).click();
    await expect(page).not.toHaveURL(original);
    // The original is shown until the copy is.
    await expect(page.getByRole('textbox', { name: 'Board name' })).toHaveValue('Frames (copy)');
    await expect(titleOf(page, 'Group')).toBeVisible();
    const title = await centerOf(titleOf(page, 'Group'));
    const before = await between(page, 'Group', 'Inside');
    const { y } = title;
    await drag(page, title, by(title, 0, 100));
    expect((await centerOf(titleOf(page, 'Group'))).y).toBeGreaterThan(y + 80);
    expect(await between(page, 'Group', 'Inside')).toEqual(before);
    const moved = await positionOnBoard(nodeNamed(page, 'Inside'));
    await waitUntilSaved(page);
    await page.goto(original);
    expect(await positionOnBoard(nodeNamed(page, 'Inside'))).not.toBe(moved);
  });

  test('a second tab follows, and both can work on the same frame', async ({ page, context }) => {
    await startBoard(page, { Inside: IN_FRAME, Second: ALSO_IN_FRAME });
    await addFrame(page, [LEFT, TOP], 'Group');
    await waitUntilSaved(page);
    const other = await context.newPage();
    await other.goto(page.url());
    await expect(frameNamed(other, 'Group')).toBeVisible();

    await context.setOffline(true);
    const title = await centerOf(titleOf(page, 'Group'));
    await drag(page, title, by(title, 0, 100));
    await titleOf(other, 'Group').dblclick();
    await other.keyboard.type('Named elsewhere');
    await other.keyboard.press('Enter');
    await context.setOffline(false);
    await expect(frameNamed(page, 'Named elsewhere')).toBeVisible({ timeout: 40_000 });
    await expect
      .poll(async () => [
        await positionOnBoard(frameNamed(other, 'Named elsewhere')),
        await positionOnBoard(nodeNamed(other, 'Inside')),
      ])
      .toEqual([
        await positionOnBoard(frameNamed(page, 'Named elsewhere')),
        await positionOnBoard(nodeNamed(page, 'Inside')),
      ]);
  });

  test('are grabbed by the title although a connection passes over it', async ({ page }) => {
    await startBoard(page, { Above: [470, 120], Below: [470, 420] });
    await nodeNamed(page, 'Above').hover();
    await drag(page, { x: 470, y: 141 }, await centerOf(nodeNamed(page, 'Below')));
    await page.keyboard.press('Escape');
    await expect(page.locator('.react-flow__edge')).toHaveCount(1);
    await addFrame(page, [LEFT, TOP], 'A title that is longer');
    await page.keyboard.press('Escape');
    const title = titleOf(page, 'A title that is longer');
    const before = await positionOnBoard(title);
    const { y } = await centerOf(title);
    await drag(page, { x: 470, y }, { x: 600, y: y + 80 });
    expect(await positionOnBoard(title)).not.toBe(before);
  });

  test('look right in both themes', async ({ page }) => {
    await startBoard(page, { Inside: IN_FRAME });
    await addFrame(page, [LEFT, TOP], 'Group');
    const fill = () =>
      page
        .locator('.canvas-frame')
        .evaluate((element) => getComputedStyle(element).backgroundColor);
    const dark = await fill();
    await page.getByRole('button', { name: /theme/i }).first().click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(await fill()).not.toBe(dark);
  });
});
