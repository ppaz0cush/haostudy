import type { Page } from '@playwright/test';
import {
  centerOf,
  drag,
  emptySpot,
  expect,
  node,
  nodeNamed,
  openBoard,
  positionOnBoard,
  reload,
  test,
} from './fixtures';

type Layout = Record<string, { x: number; y: number; width: number; height: number }>;

/** Place and size of every concept on the board, independent of zoom and scrolling. */
const layoutOf = (page: Page): Promise<Layout> =>
  page.locator('.react-flow__node').evaluateAll((nodes) =>
    Object.fromEntries(
      (nodes as HTMLElement[]).map((element) => {
        const { offsetWidth: width, offsetHeight: height, style, dataset } = element;
        const { e: x, f: y } = new DOMMatrix(style.transform);
        return [dataset.id!.split('--').at(-1), { x, y, width, height }];
      }),
    ),
  );

const changedIn = (before: Layout, after: Layout) =>
  Object.keys(before)
    .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
    .toSorted();

const overlapsIn = (layout: Layout) =>
  Object.entries(layout)
    .toSorted(([a], [b]) => a.localeCompare(b))
    .flatMap(([a, one], index, all) =>
      all
        .slice(index + 1)
        .filter(
          ([, two]) =>
            one.x < two.x + two.width &&
            two.x < one.x + one.width &&
            one.y < two.y + two.height &&
            two.y < one.y + one.height,
        )
        .map(([b]) => `${a} and ${b}`),
    );

test.describe('boards', () => {
  test('creating a concept takes a double-click, a name and Enter', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    const spot = await emptySpot(page);
    await page.mouse.dblclick(spot.x, spot.y);
    await page.keyboard.type('Redis Vector Sets');
    await page.keyboard.press('Enter');
    await expect(nodeNamed(page, 'Redis Vector Sets')).toBeVisible();

    await reload(page);
    await expect(nodeNamed(page, 'Redis Vector Sets')).toBeVisible();
    // It is a real concept in the board's topic, not just a drawing.
    await page.goto('/knowledge');
    await page.getByLabel('Filter concepts').fill('redis vector sets');
    const row = page.getByRole('row', { name: /Redis Vector Sets/ });
    await expect(row.locator('[data-column=topics]')).toHaveText('Redis');
  });

  test('concepts that are added one after the other get places of their own', async ({ page }) => {
    const add = async (title: string) => {
      await page.keyboard.press('n');
      await page.keyboard.type(title);
      await page.keyboard.press('Enter');
      await expect(nodeNamed(page, title)).toBeVisible();
    };
    await openBoard(page, 'redis-overview');
    const before = overlapsIn(await layoutOf(page));
    await add('In the middle of many');
    expect(overlapsIn(await layoutOf(page))).toEqual(before);

    await page.goto('/boards');
    await page.getByRole('button', { name: 'New board' }).click();
    await page.keyboard.type('Empty at first');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Double-click anywhere')).toBeVisible();
    const names = ['Memcached 2', 'Valkey 2', 'KeyDB', 'Dragonfly', 'Garnet', 'Hazelcast'];
    for (const name of names) await add(name);
    const layout = await layoutOf(page);
    expect(Object.keys(layout)).toHaveLength(names.length);
    expect(overlapsIn(layout)).toEqual([]);
    // Where the user looks, not somewhere below everything else.
    for (const name of names) await expect(nodeNamed(page, name)).toBeInViewport();
  });

  test('the first concept of a board appears where the pointer is', async ({ page }) => {
    await page.goto('/boards');
    await page.getByRole('button', { name: 'New board' }).click();
    await page.keyboard.type('Empty at first');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Double-click anywhere')).toBeVisible();
    const spot = await emptySpot(page);
    await page.mouse.dblclick(spot.x, spot.y);
    await page.keyboard.type('Right here');
    await page.keyboard.press('Enter');
    const place = await centerOf(nodeNamed(page, 'Right here'));
    expect(Math.hypot(place.x - spot.x, place.y - spot.y)).toBeLessThan(10);
  });

  test('suggests an existing concept instead of creating a duplicate', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    const spot = await emptySpot(page);
    await page.mouse.dblclick(spot.x, spot.y);
    await page.keyboard.type('rate limiting');
    await expect(page.getByRole('option', { selected: true })).toContainText('Rate Limiting');
    await expect(page.getByRole('option', { name: /Create another/ })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(node(page, 'rate-limiting')).toBeVisible();

    // The second time, it is there already.
    const nodes = page.locator('.react-flow__node');
    const count = await nodes.count();
    await page.mouse.dblclick(spot.x - 200, spot.y);
    await page.keyboard.type('rate limiting');
    await page.keyboard.press('Enter');
    await expect(nodes.and(page.locator('.selected'))).toContainText('Rate Limiting');
    await expect(nodes).toHaveCount(count);
  });

  test('a board opens in its place and does not move under the pointer', async ({ page }) => {
    await page.goto('/boards');
    const places = page.evaluate(
      (id) =>
        new Promise<string[]>((resolve) => {
          const seen: string[] = [];
          const eachFrame = () => {
            const element = document.querySelector(`[data-testid="${id}"]`);
            // The timer runs after the frame has been painted, so this is what the user sees.
            setTimeout(() => {
              const box = element?.getBoundingClientRect();
              if (box) seen.push(`${Math.round(box.x)}, ${Math.round(box.y)}`);
              if (seen.length < 40) requestAnimationFrame(eachFrame);
              else resolve([...new Set(seen)]);
            });
          };
          requestAnimationFrame(eachFrame);
        }),
      'node-cpt_redis-pubsub',
    );
    await page.getByRole('link', { name: 'Redis Overview' }).first().click();
    expect(await places).toHaveLength(1);
  });

  test('moved nodes keep their position, independently of other boards', async ({ page }) => {
    await openBoard(page, 'redis-in-practice');
    const elsewhere = await positionOnBoard(node(page, 'rate-limiting'));
    await openBoard(page, 'system-design-blocks');
    const target = node(page, 'rate-limiting');
    const before = await positionOnBoard(target);
    const start = await centerOf(target);
    await drag(page, start, { x: start.x + 60, y: start.y + 50 });
    const moved = await positionOnBoard(target);
    expect(moved).not.toBe(before);

    await reload(page);
    await expect(target).toBeVisible();
    expect(await positionOnBoard(target)).toBe(moved);
    await openBoard(page, 'redis-in-practice');
    expect(await positionOnBoard(node(page, 'rate-limiting'))).toBe(elsewhere);
  });

  test('several selected concepts move together, as one step', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    const before = await layoutOf(page);
    await node(page, 'valkey').click();
    await node(page, 'memcached').click({ modifiers: ['Shift'] });
    const start = await centerOf(node(page, 'valkey'));
    await drag(page, start, { x: start.x + 40, y: start.y + 60 });
    const after = await layoutOf(page);
    expect(changedIn(before, after)).toEqual(['memcached', 'valkey']);
    const stepOf = (key: string) => [
      after[key]!.x - before[key]!.x,
      after[key]!.y - before[key]!.y,
    ];
    expect(stepOf('memcached')).toEqual(stepOf('valkey'));

    await page.keyboard.press('Control+z');
    await expect.poll(() => layoutOf(page)).toEqual(before);
  });

  test('a concept is resized at its corner and keeps its size', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    const before = await layoutOf(page);
    await node(page, 'valkey').click();
    const corner = await centerOf(page.locator('.concept-resize-handle.bottom.right'));
    await drag(page, corner, { x: corner.x + 50, y: corner.y + 40 });
    const after = await layoutOf(page);
    expect(changedIn(before, after)).toEqual(['valkey']);
    const [old, now] = [before.valkey!, after.valkey!];
    expect([now.x, now.y]).toEqual([old.x, old.y]);
    expect(now.width).toBeGreaterThan(old.width + 40);
    expect(now.height).toBeGreaterThan(old.height + 30);

    await reload(page);
    await expect.poll(() => layoutOf(page)).toEqual(after);
  });

  test('arranging a selection leaves the other concepts where they are', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    const before = await layoutOf(page);
    const chosen = ['memcached', 'redis-pubsub', 'valkey'];
    for (const key of chosen) await node(page, key).click({ modifiers: ['Shift'] });
    await node(page, 'valkey').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Arrange selection' }).click();
    await page.getByRole('menuitem', { name: 'In layers' }).click();
    await expect.poll(async () => changedIn(before, await layoutOf(page))).not.toEqual([]);
    const after = await layoutOf(page);
    expect(chosen).toEqual(expect.arrayContaining(changedIn(before, after)));
    const partOf = (layout: Layout) => Object.fromEntries(chosen.map((key) => [key, layout[key]!]));
    expect(overlapsIn(partOf(after))).toEqual([]);

    await page.keyboard.press('Control+z');
    await expect.poll(() => layoutOf(page)).toEqual(before);
  });

  test('arranging all concepts ends overlaps, and can be undone', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    await drag(page, await centerOf(node(page, 'valkey')), await centerOf(node(page, 'memcached')));
    const before = await layoutOf(page);
    expect(overlapsIn(before)).toEqual(['memcached and valkey']);
    await page.getByRole('button', { name: 'Arrange', exact: true }).click();
    await page.getByRole('menuitem', { name: 'By closeness' }).click();
    await expect.poll(async () => overlapsIn(await layoutOf(page))).toEqual([]);
    expect(Object.keys(await layoutOf(page))).toHaveLength(Object.keys(before).length);

    await page.keyboard.press('Control+z');
    await expect.poll(() => layoutOf(page)).toEqual(before);
  });

  test('arranging leaves concepts alone that are hidden at the moment', async ({ page }) => {
    await openBoard(page, 'redis-in-practice');
    const before = await layoutOf(page);
    await node(page, 'rate-limiting').click();
    await page.keyboard.press('f');
    await page.getByRole('button', { name: 'Hide others' }).click();
    const shown = Object.keys(await layoutOf(page));
    expect(shown.length).toBeLessThan(Object.keys(before).length);
    await page.getByRole('button', { name: 'Arrange', exact: true }).click();
    await page.getByRole('menuitem', { name: 'By closeness' }).click();
    await expect.poll(async () => changedIn(before, await layoutOf(page))).not.toEqual([]);

    await page.keyboard.press('Control+a');
    await expect(page.locator('.react-flow__node.selected')).toHaveCount(shown.length);
    await page.getByRole('button', { name: 'Show others' }).click();
    await expect.poll(async () => Object.keys(await layoutOf(page))).toEqual(Object.keys(before));
    await expect(page.locator('.react-flow__node.selected')).toHaveCount(shown.length);
    expect(shown).toEqual(expect.arrayContaining(changedIn(before, await layoutOf(page))));
  });

  test('undo and redo cover moving and removing', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    const target = node(page, 'redis-pubsub');
    const before = await positionOnBoard(target);
    const start = await centerOf(target);
    await drag(page, start, { x: start.x - 20, y: start.y + 70 });
    const moved = await positionOnBoard(target);
    expect(moved).not.toBe(before);
    await page.keyboard.press('Delete');
    await expect(target).toHaveCount(0);
    await page.keyboard.press('Control+z');
    await expect(target).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect.poll(() => positionOnBoard(target)).toBe(before);
    await page.keyboard.press('Control+Shift+z');
    await expect.poll(() => positionOnBoard(target)).toBe(moved);
  });

  test('renaming and connecting are part of the undo history of the board', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    const target = node(page, 'redis-pubsub');
    const start = await centerOf(target);
    await drag(page, start, { x: start.x - 20, y: start.y + 70 });
    const moved = await positionOnBoard(target);
    await page.keyboard.press('F2');
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Renamed');
    await page.keyboard.press('Enter');
    await expect(target).toContainText('Renamed');
    await node(page, 'valkey').click();
    await page.keyboard.press('r');
    await page.getByRole('combobox', { name: 'Which concept?' }).fill('memcached');
    await page.keyboard.press('Enter');
    await expect(page.locator('.relationship-strong')).toHaveCount(1);

    await page.keyboard.press('Control+z');
    await expect(page.locator('.relationship-strong')).toHaveCount(0);
    await page.keyboard.press('Control+z');
    await expect(target).toContainText('Redis Pub/Sub');
    expect(await positionOnBoard(target)).toBe(moved);
  });

  test('connecting to a new concept is one step, and so is taking it back', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    const before = await layoutOf(page);
    await node(page, 'valkey').click();
    await page.keyboard.press('r');
    await page.getByRole('combobox', { name: 'Which concept?' }).fill('Dragonfly');
    await page.getByRole('option', { name: 'Create “Dragonfly”' }).click();
    await expect(nodeNamed(page, 'Dragonfly')).toBeVisible();
    await expect(page.locator('.react-flow__node.selected')).toContainText('Dragonfly');
    await expect(page.locator('.relationship-strong')).toHaveCount(1);

    await page.keyboard.press('Control+z');
    await expect(nodeNamed(page, 'Dragonfly')).toHaveCount(0);
    expect(await layoutOf(page)).toEqual(before);
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'Search' }).fill('Dragonfly');
    await expect(page.getByText('Nothing found for “Dragonfly”')).toBeVisible();
  });

  test('undo on a board also covers what was done elsewhere, newest first', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    const target = node(page, 'redis-pubsub');
    const before = await positionOnBoard(target);
    const start = await centerOf(target);
    await drag(page, start, { x: start.x - 20, y: start.y + 70 });
    const moved = await positionOnBoard(target);
    await node(page, 'valkey').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Delete concept everywhere' }).click();
    await expect(node(page, 'valkey')).toHaveCount(0);
    await expect(page.getByText('Deleted “Valkey”')).toBeVisible();

    await page.keyboard.press('Control+z');
    await expect(node(page, 'valkey')).toBeVisible();
    await expect(page.getByText('Undone: delete “Valkey”')).toBeVisible();
    await expect(page.getByText('Deleted “Valkey”')).toHaveCount(0);
    expect(await positionOnBoard(target)).toBe(moved);
    await page.keyboard.press('Control+z');
    await expect.poll(() => positionOnBoard(target)).toBe(before);
    await expect(page.getByText(/^Undone: /)).toHaveText('Undone: move concept');

    // The buttons do the same, and leave the focus in the header.
    await page.getByRole('button', { name: 'Redo: Move concept' }).click();
    await expect.poll(() => positionOnBoard(target)).toBe(moved);
    await expect(page.getByText('Redone: move concept')).toBeVisible();
    await page.keyboard.press('Control+Shift+z');
    await expect(node(page, 'valkey')).toHaveCount(0);
  });

  test('removing a node keeps the concept and its document', async ({ page }) => {
    await openBoard(page, 'redis-in-practice');
    await node(page, 'rate-limiting').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Remove from board' }).click();
    await expect(node(page, 'rate-limiting')).toHaveCount(0);
    await reload(page);
    await expect(node(page, 'redis')).toBeVisible();
    await expect(node(page, 'rate-limiting')).toHaveCount(0);

    await openBoard(page, 'api-gateway');
    await expect(node(page, 'rate-limiting')).toBeVisible();
    await page.goto('/concepts/cpt_rate-limiting');
    await expect(page.getByTestId('document-editor')).toContainText('A limit is a policy');
  });

  test('keys in the side panel leave the selected concept alone', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    const target = node(page, 'memcached');
    const place = await positionOnBoard(target);
    await target.dblclick();
    const panel = page.getByRole('complementary', { name: 'Concept' });
    await panel.getByRole('tab', { name: 'Connections' }).click();
    for (const key of ['Delete', 'Backspace', 'ArrowRight', 'F2', 'f']) {
      await page.keyboard.press(key);
    }
    await expect(target).toBeVisible();
    expect(await positionOnBoard(target)).toBe(place);
    await expect(page.getByLabel('Concept name')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Back to board' })).toHaveCount(0);

    // What had the focus is gone then, but the next key is still not meant for the board.
    await panel.getByRole('button', { name: 'Edit connection' }).first().click();
    await page.getByRole('menuitem', { name: 'Delete connection' }).click();
    await expect(page.getByText('Connection deleted')).toBeVisible();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.keyboard.press('Delete');
    await expect(target).toBeVisible();

    // A click on the concept is enough to go on with the board.
    await target.click();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => positionOnBoard(target)).not.toBe(place);
    await page.keyboard.press('Delete');
    await expect(target).toHaveCount(0);
  });

  test('keys work right after opening a board from the list', async ({ page }) => {
    await page.goto('/boards');
    await page.getByRole('grid').getByRole('link', { name: 'Redis Overview' }).click();
    await expect(node(page, 'valkey')).toBeVisible();
    await page.keyboard.press('Control+a');
    await expect(page.locator('.react-flow__node:not(.selected)')).toHaveCount(0);
    await page.keyboard.press('n');
    await expect(page.getByPlaceholder('Concept name')).toBeFocused();
  });

  test('Tab leads out of the edge of the sidebar and into messages', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    await node(page, 'valkey').click();
    await page.keyboard.press('Delete');
    await node(page, 'redis').click();
    await page.getByRole('separator', { name: 'Resize sidebar' }).focus();
    await page.keyboard.press('Tab');
    await expect(page.getByPlaceholder('Concept name')).toHaveCount(0);
    await page.keyboard.press('F6');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Undo', exact: true }).last()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(node(page, 'valkey')).toBeVisible();
  });

  test('Escape closes the side panel first when the focus is there', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    const target = node(page, 'valkey');
    const selected = page.locator('.react-flow__node.selected');
    await target.dblclick();
    const panel = page.getByRole('complementary', { name: 'Concept' });
    await expect(panel).toBeVisible();
    // Selected again while the panel is open, so the selection is what came last.
    const spot = await emptySpot(page);
    await page.mouse.click(spot.x, spot.y);
    await expect(selected).toHaveCount(0);
    await target.click();
    await panel.getByRole('tab', { name: 'Connections' }).click();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(selected).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(selected).toHaveCount(0);
  });

  test('Delete leaves a connection alone that is not on the board any more', async ({ page }) => {
    const line = page.locator('[data-id="rel_redis--redis-session-store"]');
    const clickLine = async (button: 'left' | 'right') => {
      const middle = await centerOf(line.locator('text'));
      await page.mouse.click(middle.x, middle.y, { button });
    };
    await openBoard(page, 'redis-overview');
    await clickLine('right');
    await page.getByRole('menuitem', { name: 'Hide on this board' }).click();
    await expect(line).toHaveCount(0);
    await page.keyboard.press('Delete');
    await openBoard(page, 'redis-in-practice');
    await expect(line).toHaveCount(1);

    await clickLine('left');
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await expect(page.locator('.react-flow__node')).toHaveCount(0);
    await page.keyboard.press('Delete');
    await page.goto('/explore/cpt_redis-session-store');
    await expect(line).toHaveCount(1);
  });

  test('holding Delete removes concepts from the board, but no connection', async ({ page }) => {
    const line = page.locator('[data-id="rel_redis--redis-session-store"]');
    await openBoard(page, 'redis-overview');
    const middle = await centerOf(line.locator('text'));
    await page.mouse.click(middle.x, middle.y);
    await page.keyboard.press('Control+a');
    await page.keyboard.down('Delete');
    await expect(page.locator('.react-flow__node')).toHaveCount(0);
    await page.keyboard.down('Delete');
    await page.keyboard.up('Delete');
    await openBoard(page, 'redis-in-practice');
    await expect(line).toHaveCount(1);
  });

  test('dragging between nodes connects them and offers the kind of connection', async ({
    page,
  }) => {
    await openBoard(page, 'redis-overview');
    const source = node(page, 'valkey');
    await source.hover();
    const box = (await source.boundingBox())!;
    const target = await centerOf(node(page, 'redis-hash-tags'));
    await drag(page, { x: box.x + box.width / 2, y: box.y - 1 }, target);
    await page.getByRole('menuitem', { name: 'alternative to' }).click();

    await reload(page);
    await node(page, 'valkey').dblclick();
    const panel = page.getByRole('complementary', { name: 'Concept' });
    await panel.getByRole('tab', { name: 'Connections 1' }).click();
    await expect(panel.getByRole('heading', { name: 'alternative to' })).toBeVisible();
    await expect(panel.getByRole('link', { name: 'Hash Tags' })).toBeVisible();
  });

  test('connecting two concepts again adds a second kind of connection', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    const source = node(page, 'valkey');
    const box = (await source.boundingBox())!;
    const target = await centerOf(node(page, 'redis-hash-tags'));
    const connect = () => drag(page, { x: box.x + box.width / 2, y: box.y - 1 }, target);
    const header = page.locator('header').filter({ hasText: 'Redis Overview' });
    await expect(header).toContainText(', 90 connections');
    await source.hover();
    await connect();
    await page.keyboard.press('Escape');
    await expect(header).toContainText(', 91 connections');

    // Drawing a hidden connection shows it again, and only looking at the menu adds nothing.
    const middle = await centerOf(page.locator('.react-flow__edge.selected text'));
    await page.mouse.click(middle.x, middle.y, { button: 'right' });
    await page.getByRole('menuitem', { name: 'Hide on this board' }).click();
    await expect(header).toContainText(', 90 connections');
    await connect();
    const kinds = page.getByRole('menuitem');
    await expect(kinds.filter({ has: page.getByLabel('Selected') })).toHaveText(['related to']);
    await page.keyboard.press('Escape');
    await expect(kinds).toHaveCount(0);
    await expect(header).toContainText(', 91 connections');

    await connect();
    await page.getByRole('menuitem', { name: 'alternative to' }).click();
    await expect(header).toContainText(', 92 connections');
    await source.dblclick();
    const panel = page.getByRole('complementary', { name: 'Concept' });
    await panel.getByRole('tab', { name: 'Connections 2' }).click();
    await expect(panel.getByRole('heading', { name: 'related to' })).toBeVisible();
    await expect(panel.getByRole('heading', { name: 'alternative to' })).toBeVisible();
  });

  test('choosing the kind of a hidden connection shows that one again', async ({ page }) => {
    const line = page.locator('[data-id="rel_redis--redis-session-store"]');
    const header = page.locator('header').filter({ hasText: 'Redis Overview' });
    await openBoard(page, 'redis-overview');
    const middle = await centerOf(line.locator('text'));
    await page.mouse.click(middle.x, middle.y, { button: 'right' });
    await page.getByRole('menuitem', { name: 'Hide on this board' }).click();
    await expect(line).toHaveCount(0);

    const source = node(page, 'redis');
    await source.hover();
    const box = (await source.boundingBox())!;
    const target = await centerOf(node(page, 'redis-session-store'));
    await drag(page, { x: box.x + box.width / 2, y: box.y - 1 }, target);
    await page.getByRole('menuitem', { name: 'enables' }).click();
    await expect(line).toHaveCount(1);
    await expect(header).toContainText(', 90 connections');
  });

  test('a connection hidden on one board stays on others', async ({ page }) => {
    const line = page.locator('[data-id="rel_redis--redis-session-store"]');
    await openBoard(page, 'redis-overview');
    const middle = await centerOf(line.locator('text'));
    await page.mouse.click(middle.x, middle.y, { button: 'right' });
    await page.getByRole('menuitem', { name: 'Hide on this board' }).click();
    await expect(line).toHaveCount(0);
    await openBoard(page, 'redis-in-practice');
    await expect(line).toHaveCount(1);

    await openBoard(page, 'redis-overview');
    await expect(line).toHaveCount(0);
    const spot = await emptySpot(page);
    await page.mouse.click(spot.x, spot.y, { button: 'right' });
    await page.getByRole('menuitem', { name: 'Show 1 hidden connection' }).click();
    await expect(line).toHaveCount(1);
  });

  test('dropping a connection on empty space creates a connected concept', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    const source = node(page, 'valkey');
    await source.hover();
    const box = (await source.boundingBox())!;
    await drag(
      page,
      { x: box.x + box.width / 2, y: box.y + box.height + 1 },
      await emptySpot(page),
    );
    await page.keyboard.type('Redis License Change');
    await page.keyboard.press('Enter');
    await expect(nodeNamed(page, 'Redis License Change')).toBeVisible();
    await expect(page.locator('.react-flow__edge.selected, .relationship-strong')).toHaveCount(1);
  });

  test('a concept is drawn as high as the lines of its name, and small again without them', async ({
    page,
  }) => {
    await openBoard(page, 'redis-overview');
    const before = await layoutOf(page);
    const rename = async (...lines: string[]) => {
      await node(page, 'valkey').click();
      await page.keyboard.press('F2');
      await page.keyboard.press('Control+a');
      for (const [index, line] of lines.entries()) {
        if (index > 0) await page.keyboard.press('Shift+Enter');
        await page.keyboard.type(line);
      }
      await page.keyboard.press('Enter');
    };
    await rename('Valkey', 'A fork of Redis', 'Since 2024', 'Open source');
    const name = node(page, 'valkey').getByText('A fork of Redis');
    await expect(name).toBeVisible();
    const high = await layoutOf(page);
    expect(changedIn(before, high)).toEqual(['valkey']);
    expect(high.valkey!.height).toBe(78);

    // Only the width is changed, so the height still belongs to the lines.
    const edge = await centerOf(page.locator('.concept-resize-handle.bottom.right'));
    await drag(page, edge, { x: edge.x + 40, y: edge.y });
    await expect
      .poll(async () => (await layoutOf(page)).valkey!.width)
      .not.toBe(high.valkey!.width);
    await reload(page);
    await expect.poll(async () => (await layoutOf(page)).valkey?.height).toBe(78);
    await rename('Valkey');
    await expect
      .poll(async () => (await layoutOf(page)).valkey!.height)
      .toBe(before.valkey!.height);
  });

  test('renaming on one board renames the concept everywhere', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    await node(page, 'redis-pubsub').click();
    await page.keyboard.press('F2');
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Publish/Subscribe');
    await page.keyboard.press('Enter');
    await expect(node(page, 'redis-pubsub')).toContainText('Publish/Subscribe');
    await openBoard(page, 'messaging-compared');
    await expect(node(page, 'redis-pubsub')).toContainText('Publish/Subscribe');
  });

  test('focus, hide and expand are temporary and restore the layout', async ({ page }) => {
    await openBoard(page, 'redis-in-practice');
    const total = await page.locator('.react-flow__node').count();
    const target = node(page, 'rate-limiting');
    const before = await positionOnBoard(target);

    await target.click();
    await page.keyboard.press('f');
    await expect(
      page.getByRole('status').filter({ hasText: 'Around Rate Limiting' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Hide others' }).click();
    expect(await page.locator('.react-flow__node').count()).toBeLessThan(total);
    await page.getByRole('button', { name: 'Back to board' }).click();
    await expect(page.locator('.react-flow__node')).toHaveCount(total);

    await target.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Expand connections' }).click();
    await expect.poll(() => page.locator('.react-flow__node').count()).toBeGreaterThan(total);
    await page.getByRole('button', { name: 'Back to board' }).click();
    await expect(page.locator('.react-flow__node')).toHaveCount(total);
    await expect.poll(() => positionOnBoard(target)).toBe(before);
  });

  test('a suggestion can be kept on the board', async ({ page }) => {
    await openBoard(page, 'redis-in-practice');
    await node(page, 'rate-limiting').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Expand connections' }).click();
    const suggestion = node(page, 'leaky-bucket');
    await suggestion.hover();
    await suggestion.getByRole('button', { name: 'Keep on this board' }).click();
    await page.getByRole('button', { name: 'Back to board' }).click();
    await reload(page);
    await expect(node(page, 'leaky-bucket')).toBeVisible();
  });

  test('a suggestion that is moved together with a concept is one step', async ({ page }) => {
    await openBoard(page, 'redis-in-practice');
    const before = await layoutOf(page);
    const target = node(page, 'rate-limiting');
    await target.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Expand connections' }).click();
    const suggestion = node(page, 'leaky-bucket');
    await expect(suggestion).toBeVisible();
    await target.click();
    await suggestion.click({ modifiers: ['Shift'] });
    await expect(page.locator('.react-flow__node.selected')).toHaveCount(2);
    const start = await centerOf(suggestion);
    await drag(page, start, { x: start.x + 40, y: start.y + 60 });
    await expect(suggestion.getByRole('button', { name: 'Keep on this board' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Back to board' }).click();
    await expect(suggestion).toBeVisible();
    expect(changedIn(before, await layoutOf(page))).toEqual(['rate-limiting']);

    await page.keyboard.press('Control+z');
    await expect.poll(() => layoutOf(page)).toEqual(before);
  });

  test('finding a concept centers and selects it', async ({ page }) => {
    await openBoard(page, 'interview-big-picture');
    await page.keyboard.press('Control+f');
    await page.keyboard.type('websock');
    await page.keyboard.press('Enter');
    const canvas = (await page.locator('.react-flow').boundingBox())!;
    await expect
      .poll(async () =>
        Math.abs((await centerOf(node(page, 'websockets'))).x - (canvas.x + canvas.width / 2)),
      )
      .toBeLessThan(12);
  });

  test('the view of each board is remembered', async ({ page }) => {
    await openBoard(page, 'redis-overview');
    await page.mouse.move(700, 500);
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(400);
    const before = await centerOf(node(page, 'redis'));
    await page.getByRole('link', { name: 'Boards', exact: true }).click();
    await page.getByRole('link', { name: 'Redis Overview' }).click();
    await expect.poll(async () => (await centerOf(node(page, 'redis'))).x).toBeCloseTo(before.x, 0);
  });

  test('the name is complete and every button can be reached, also in a small window beside the panel', async ({
    page,
  }) => {
    const name = page.getByRole('textbox', { name: 'Board name' });
    const isCut = () => name.evaluate((field) => field.scrollWidth > field.clientWidth);
    await openBoard(page, 'interview-big-picture');
    await expect(page.getByRole('main').getByText('Distributed Systems')).toBeVisible();
    expect(await isCut()).toBe(false);

    await page.setViewportSize({ width: 1000, height: 800 });
    await page.goto('/boards/brd_interview-big-picture?peek=concept:cpt_redis');
    await expect(page.getByRole('complementary', { name: 'Concept' })).toBeVisible();
    expect(await isCut()).toBe(false);
    const main = (await page.getByRole('main').boundingBox())!;
    for (const label of ['Undo', 'Find on board', 'Board actions', 'Add concept']) {
      const button = page.getByRole('main').getByRole('button', { name: label, exact: true });
      const { x, width } = (await button.boundingBox())!;
      expect(x, label).toBeGreaterThanOrEqual(main.x);
      expect(x + width, label).toBeLessThanOrEqual(main.x + main.width);
    }
  });

  test('looking around in one tab does not change the view of a board in another', async ({
    page,
    context,
  }) => {
    const zoomIn = async (tab: Page) => {
      await tab.mouse.move(700, 500);
      await tab.mouse.wheel(0, -400);
      await tab.waitForTimeout(400);
    };
    await openBoard(page, 'redis-overview');
    const other = await context.newPage();
    await openBoard(other, 'java-core');
    await page.bringToFront();
    await zoomIn(page);
    const before = await centerOf(node(page, 'redis'));
    await other.bringToFront();
    await zoomIn(other);

    await page.bringToFront();
    expect((await centerOf(node(page, 'redis'))).x).toBeCloseTo(before.x, 0);
    await reload(page);
    await expect.poll(async () => (await centerOf(node(page, 'redis'))).x).toBeCloseTo(before.x, 0);
  });

  test('the menu in the list belongs to the board that was clicked, also with others selected', async ({
    page,
  }) => {
    await page.goto('/boards');
    const rows = page.getByRole('grid', { name: 'Boards' }).getByRole('row');
    await page.getByRole('checkbox', { name: 'Select all' }).click();
    const name = await rows.nth(3).getByRole('link').first().innerText();
    await rows.nth(3).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    await expect(page.getByRole('textbox', { name: 'Board name' })).toHaveValue(name);
  });

  test('the list is filtered by topic and by what is on a board, and that is saved as a view', async ({
    page,
  }) => {
    await page.goto('/boards');
    const table = page.getByRole('grid', { name: 'Boards' });
    const count = async () => Number(await table.getAttribute('aria-rowcount'));
    const all = await count();
    const knowledge = page.getByRole('button', { name: /^(Filter by knowledge|Knowledge: )/ });
    await knowledge.click();
    await page.getByRole('combobox', { name: 'Concepts' }).fill('rate limiting');
    await page.keyboard.press('Enter');
    await expect.poll(count).toBeLessThan(all);
    const showing = await count();
    await page.getByRole('radio', { name: 'Does not contain' }).click();
    await expect.poll(count).toBe(all - showing);
    await page.getByRole('radio', { name: 'Contains', exact: true }).click();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /^Advanced/ }).click();
    await page.getByRole('button', { name: 'Condition', exact: true }).click();
    await page.getByRole('button', { name: /^Value/ }).click();
    await page.getByRole('combobox', { name: 'Topics' }).fill('redis');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect.poll(count).toBeLessThan(showing);
    const left = await count();

    await page.getByRole('button', { name: 'Save current filters as a new view' }).click();
    await page.keyboard.type('Limits');
    await page.keyboard.press('Enter');
    await page.getByRole('tab', { name: 'All', exact: true }).click();
    await expect.poll(count).toBe(all);
    await reload(page);
    await page.getByRole('tab', { name: 'Limits' }).click();
    await expect.poll(count).toBe(left);
    // Every table has its own.
    await page.goto('/questions');
    await expect(page.getByRole('tab', { name: 'All', exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Limits' })).toHaveCount(0);

    await page.goto('/boards');
    await page.getByRole('button', { name: 'New board' }).click();
    await page.keyboard.type('Gets the topic');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main').getByRole('link', { name: 'Redis' })).toBeVisible();
  });

  test('several boards get a topic or are deleted in one step', async ({ page }) => {
    await page.goto('/boards');
    const table = page.getByRole('grid', { name: 'Boards' });
    const count = async () => Number(await table.getAttribute('aria-rowcount'));
    const all = await count();
    const rows = table.getByRole('row');
    for (const index of [1, 2]) await rows.nth(index).getByRole('checkbox').click();
    await page.getByRole('button', { name: 'Add topics' }).click();
    await page.getByRole('combobox', { name: 'Topics' }).fill('testing');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(table.getByText('Testing', { exact: true })).toHaveCount(2);
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect.poll(count).toBe(all - 2);
    await page.keyboard.press('Control+z');
    await expect.poll(count).toBe(all);
    await page.keyboard.press('Control+z');
    await expect(table.getByText('Testing', { exact: true })).toHaveCount(0);
  });

  test('a board has a priority, in the list and on the board itself', async ({ page }) => {
    await page.goto('/boards');
    const table = page.getByRole('grid', { name: 'Boards' });
    const count = async () => Number(await table.getAttribute('aria-rowcount'));
    const all = await count();
    const row = page.getByRole('row', { name: /Consensus & Coordination/ });
    await expect(row).toContainText('low');
    await row.getByRole('gridcell').filter({ hasText: /^low$/ }).click();
    await page.getByRole('menuitem', { name: 'Medium' }).click();
    await expect(row).toContainText('medium');
    const text = page.getByLabel('Filter boards');
    await text.fill('consensus & coordination');
    await expect.poll(count).toBe(1);
    await table.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('p');
    await page.getByRole('menuitem', { name: 'High' }).click();
    await expect(row).toContainText('high');
    await page.keyboard.press('Control+z');
    await expect(row).toContainText('medium');

    await row.getByRole('link').first().click();
    await expect(page.locator('.react-flow__node').first()).toBeVisible();
    const badge = page.getByRole('main').getByRole('button', { name: 'Priority', exact: true });
    await expect(badge).toContainText('medium');
    await badge.click();
    await page.getByRole('menuitem', { name: 'High' }).click();
    await expect(badge).toContainText('high');
    await page.getByRole('button', { name: 'Undo: Set priority' }).click();
    await expect(badge).toContainText('medium');
    await page.getByRole('button', { name: 'Redo: Set priority' }).click();
    await expect(badge).toContainText('high');
    await reload(page);
    await expect(badge).toContainText('high');
    await page.getByRole('button', { name: 'Board actions' }).click();
    await page.getByRole('menuitem', { name: 'Duplicate board' }).click();
    await expect(page.getByRole('textbox', { name: 'Board name' })).toHaveValue(/\(copy\)$/);
    await expect(badge).toContainText('high');

    await page.goto('/boards');
    await text.fill('');
    await page.getByRole('button', { name: 'Filter by priority' }).click();
    await page.getByRole('checkbox', { name: 'High' }).click();
    await page.keyboard.press('Escape');
    await expect.poll(count).toBeLessThan(all);
    await expect(row).toHaveCount(2);
    const high = await count();
    const rows = table.getByRole('row');
    for (const index of [1, 2]) await rows.nth(index).getByRole('checkbox').click();
    const selection = page.getByRole('toolbar', { name: 'Actions for the selection' });
    await selection.getByRole('button', { name: 'Priority' }).click();
    await page.getByRole('menuitem', { name: 'Low' }).click();
    await expect.poll(count).toBe(high - 2);
    await expect(page.getByText('Set priority for 2 boards')).toBeVisible();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(count).toBe(high);
  });

  test('the description is edited from the menu, on the board and in the list', async ({
    page,
  }) => {
    const field = page.getByRole('textbox', { name: 'Board description' });
    const edit = page.getByRole('menuitem', { name: 'Edit description…' });
    await openBoard(page, 'java-core');
    const openOnBoard = async () => {
      await page.getByRole('button', { name: 'Board actions' }).click();
      await edit.click();
      await expect(field).toBeFocused();
    };
    await openOnBoard();
    await page.keyboard.type('Ngắn gọn 🚀');
    await page.keyboard.press('Enter');
    await expect(field).toHaveCount(0);

    await openOnBoard();
    await page.keyboard.type('Not this');
    await page.keyboard.press('Escape');
    await expect(field).toHaveCount(0);
    await reload(page);
    await openOnBoard();
    await expect(field).toHaveValue('Ngắn gọn 🚀');

    await page.goto('/boards');
    const row = page.getByRole('row', { name: /Java Core/ });
    await row.click({ button: 'right' });
    await edit.click();
    await expect(field).toBeFocused();
    await page.keyboard.type('From the list');
    await page.getByText(/^\d+ boards$/).click();
    await expect(row).toContainText('From the list');
    await page.keyboard.press('Control+z');
    await expect(row).toContainText('Ngắn gọn 🚀');
  });

  test('Ctrl+Z in the list takes back a new name and new topics, newest first', async ({
    page,
  }) => {
    await page.goto('/boards');
    const row = page.getByRole('row', { name: /Language features that come up/ });
    await row.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    await expect(page.getByRole('textbox', { name: 'Board name' })).toBeFocused();
    await page.keyboard.type('Renamed');
    await page.keyboard.press('Enter');
    await expect(row).toContainText('Renamed');

    const addKafka = async () => {
      await page.keyboard.type('Kafka');
      await page.keyboard.press('Enter');
      await expect(row).toContainText('Kafka');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('combobox')).toHaveCount(0);
    };
    await row.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Topics…' }).click();
    await expect(page.getByRole('combobox')).toBeFocused();
    await addKafka();
    await page.keyboard.press('Control+z');
    await expect(row).not.toContainText('Kafka');
    await row
      .getByRole('gridcell')
      .filter({ hasText: /^Java$/ })
      .click();
    await expect(page.getByRole('combobox')).toBeFocused();
    await addKafka();

    await page.keyboard.press('Control+z');
    await expect(row).not.toContainText('Kafka');
    await expect(row).toContainText('Renamed');
    await page.keyboard.press('Control+z');
    await expect(row).toContainText('Java Core');
  });

  test('a copy of a board has the same concepts, in the list and on the board itself', async ({
    page,
  }) => {
    await page.goto('/boards');
    await page.getByRole('row', { name: /Java Core/ }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Duplicate board' }).click();
    const copy = page.getByRole('row', { name: /Java Core \(copy\)/ });
    await expect(copy).toContainText('29');

    await copy.getByRole('link').first().click();
    const name = page.getByRole('textbox', { name: 'Board name' });
    await expect(name).toHaveValue('Java Core (copy)');
    await page.getByRole('button', { name: 'Board actions' }).click();
    await page.getByRole('menuitem', { name: 'Duplicate board' }).click();
    await expect(name).toHaveValue('Java Core (copy) (copy)');
    await expect(page.getByText('29 concepts')).toBeVisible();
  });

  test('deleting a board keeps its concepts and can be undone', async ({ page }) => {
    await openBoard(page, 'java-core');
    await page.getByRole('button', { name: 'Board actions' }).click();
    await page.getByRole('menuitem', { name: 'Delete board', exact: true }).click();
    await expect(page).toHaveURL(/\/boards$/);
    await expect(page.getByRole('row', { name: /Java Core/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.getByRole('row', { name: /Java Core/ })).toContainText('29');
  });
});
