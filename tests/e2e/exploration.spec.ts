import { centerOf, drag, expect, node, openBoard, positionOnBoard, reload, test } from './fixtures';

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

  test('undo takes back what was done to the picture, before anything that is not on the screen', async ({
    page,
  }) => {
    await page.goto('/concepts/cpt_rate-limiting');
    await page.getByLabel('Title').fill('Rate Limits');
    await page.keyboard.press('Enter');
    await page.getByRole('link', { name: 'Explore' }).click();
    const target = node(page, 'circuit-breaker');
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
    await page.goto('/explore/cpt_rate-limiting');
    const target = node(page, 'circuit-breaker');
    await target.dblclick();
    const panel = page.getByRole('complementary', { name: 'Concept' });
    await expect(panel).toBeVisible();
    // Selected again while the panel is open, so the selection is what came last.
    await page.locator('.react-flow__pane').click({ position: { x: 60, y: 60 } });
    await expect(page.locator('.react-flow__node.selected')).toHaveCount(0);
    await target.click();
    await panel.getByRole('tab', { name: 'Connections' }).click();
    await page.keyboard.press('Delete');
    await expect(target).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(page.locator('.react-flow__node.selected')).toHaveCount(1);
  });

  test('direction and kind of connection narrow the view and survive a reload', async ({
    page,
  }) => {
    await page.goto('/explore/cpt_rate-limiting');
    const nodes = page.locator('.react-flow__node');
    await expect(node(page, 'token-bucket')).toBeVisible();
    await page.getByRole('radio', { name: 'Outgoing' }).click();
    // Token Bucket implements Rate Limiting: that connection points inwards.
    await expect(node(page, 'token-bucket')).toHaveCount(0);
    await page.getByRole('radio', { name: 'Incoming' }).click();
    await expect(node(page, 'token-bucket')).toBeVisible();

    const incoming = await nodes.count();
    await page.getByRole('button', { name: 'Filter by kind' }).click();
    await page.getByRole('checkbox', { name: 'implements' }).click();
    await expect(node(page, 'token-bucket')).toBeVisible();
    await expect.poll(() => nodes.count()).toBeLessThan(incoming);
    const narrowed = await nodes.count();
    await reload(page);
    await expect(nodes).toHaveCount(narrowed);
  });

  test('a label of the user narrows the view like a kind', async ({ page }) => {
    const nodes = page.locator('.react-flow__node');
    const filter = page.getByRole('button', { name: 'Filter by kind' });
    await page.goto('/explore/cpt_rate-limiting');
    await expect(node(page, 'token-bucket')).toBeVisible();
    const all = await nodes.count();
    await filter.click();
    await expect(page.getByRole('checkbox', { name: 'implements' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Giới hạn' })).toHaveCount(0);

    await page.goto('/concepts/cpt_rate-limiting');
    const row = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('link', { name: 'Token Bucket', exact: true }) })
      .filter({ has: page.getByRole('button', { name: 'Edit connection' }) });
    await row.hover();
    await row.getByRole('button', { name: 'Edit connection' }).click();
    await page.getByRole('menuitem', { name: 'Edit label…' }).click();
    await page.getByLabel('Connection label').fill('Giới hạn, v1.2 & more 🙂');
    await page.keyboard.press('Enter');
    await expect(row).toContainText('Giới hạn');

    await page.getByRole('link', { name: 'Explore' }).click();
    await filter.click();
    await page.getByRole('checkbox', { name: 'Giới hạn, v1.2 & more 🙂' }).click();
    await expect(nodes).toHaveCount(2);
    await expect(node(page, 'token-bucket')).toBeVisible();
    await reload(page);
    await expect(nodes).toHaveCount(2);

    // The list still has what else can be chosen, and nothing from other places.
    await page.getByRole('button', { name: 'Kind: Giới hạn, v1.2 & more 🙂', exact: true }).click();
    await expect(page.getByRole('checkbox', { name: '429 with Retry-After' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'anti-corruption layer' })).toHaveCount(0);
    // Together with a kind there is more to see, and one click shows everything again.
    await page.getByRole('checkbox', { name: 'solves' }).click();
    await expect.poll(() => nodes.count()).toBeGreaterThan(2);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Clear kind filter' }).click();
    await expect(nodes).toHaveCount(all);
  });

  test('a question is shown with its concepts, which can be expanded and kept', async ({
    page,
  }) => {
    await page.goto('/questions/qst_redis-01');
    const concepts = page.getByRole('region', { name: 'Related knowledge' }).getByRole('listitem');
    await expect(concepts.first()).toBeVisible();
    const linked = await concepts.count();
    await page.getByRole('link', { name: 'Open graph' }).click();
    const nodes = page.locator('.react-flow__node');
    const question = page.getByTestId('node-qst_redis-01');
    await expect(question).toBeVisible();
    await expect(nodes).toHaveCount(linked + 1);

    // What a question is about does not depend on the direction of connections.
    await page.getByRole('radio', { name: 'Incoming' }).click();
    await expect(nodes).toHaveCount(linked + 1);
    await page.getByRole('radio', { name: 'All' }).click();
    await page
      .getByTitle(/Show \d+ more/)
      .first()
      .click();
    await expect.poll(() => nodes.count()).toBeGreaterThan(linked + 1);

    await question.dblclick();
    const panel = page.getByRole('complementary', { name: 'Question' });
    await expect(panel.getByRole('button', { name: 'Reveal answer' })).toBeVisible();
    await page.keyboard.press('Escape');

    const shown = await nodes.count();
    await page.getByRole('button', { name: 'Save as board' }).click();
    await page.getByRole('menuitem', { name: 'New board, arranged like this' }).click();
    await expect(page).toHaveURL(/\/boards\//);
    await expect(nodes).toHaveCount(shown - 1);
    await page.goBack();
    await expect(question).toBeVisible();
  });

  test('a question without knowledge offers to link some', async ({ page }) => {
    await page.goto('/questions');
    await page.getByRole('button', { name: 'New question' }).click();
    await page.keyboard.type('Why is the sky blue?');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/peek=question/);
    const id = new URL(page.url()).searchParams.get('peek')!.split(':')[1];
    await reload(page);
    await page.goto(`/explore/${id}`);
    await page.getByRole('button', { name: 'Link knowledge' }).click();
    await page.keyboard.type('token bucket');
    await page.keyboard.press('Enter');
    await expect(node(page, 'token-bucket')).toBeVisible();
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

  test('"Undo" in a message keeps a new board that was rearranged, and says so', async ({
    page,
  }) => {
    await page.goto('/explore/cpt_consistent-hashing');
    await expect(node(page, 'consistent-hashing')).toBeVisible();
    await page.getByRole('button', { name: 'Save as board' }).click();
    await page.getByRole('menuitem', { name: 'New board, arranged like this' }).click();
    await expect(page).toHaveURL(/\/boards\//);
    const concept = node(page, 'consistent-hashing');
    const before = await positionOnBoard(concept);
    const { x, y } = await centerOf(concept);
    await drag(page, { x, y }, { x, y: y + 90 });
    await expect.poll(() => positionOnBoard(concept)).not.toBe(before);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.getByText('Not undone: create board')).toBeVisible();
    await expect(concept).toBeVisible();
  });
});
