import type { Locator, Page } from '@playwright/test';
import {
  centerOf,
  drag,
  expect,
  positionOnBoard,
  reload,
  sidebar,
  test,
  visit,
  waitUntilSaved,
} from './fixtures';
import type { TestServer } from './server';
import { mindmapWith, readStored, saveElsewhere, storeMindmap } from './stored';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const map = (page: Page) => page.getByRole('application', { name: 'Mindmap' });
/** Only the words of the branch itself, so that a longer one with the same beginning is another. */
const words = (page: Page, text: string) => branches(page).getByText(text, { exact: true });
const field = (page: Page) => page.getByRole('textbox', { name: 'Words of the branch' });
const branch = (page: Page, text: string) =>
  map(page)
    .locator('.map-node')
    .filter({ has: page.getByText(text, { exact: true }) });
const branches = (page: Page) => map(page).locator('.map-node');
const bar = (page: Page) => page.getByRole('toolbar', { name: 'Branch' });
const mode = (page: Page, name: 'View' | 'Edit') => page.getByRole('radio', { name, exact: true });
const placeOf = (page: Page, text: string) => positionOnBoard(branch(page, text));
const sort = (page: Page) => page.getByRole('button', { name: 'Sort', exact: true });
const line = (page: Page, text: string) =>
  map(page).locator('.map-grab', { has: page.locator('title', { hasText: text }) });
const label = (page: Page, text: string) => map(page).locator('.map-label', { hasText: text });
const picture = (scope: Page | Locator) => scope.locator('.mindmap-picture svg');

/** Where it comes to rest: branches glide to their places. */
async function middleOf(locator: Locator): Promise<{ x: number; y: number }> {
  await locator.evaluate(async (element) => {
    const gliding = () => element.closest('.mindmap')!.getAnimations({ subtree: true });
    while (gliding().length > 0)
      await Promise.allSettled(gliding().map(({ finished }) => finished));
  });
  return centerOf(locator);
}

const ID = 'brd_map';
const CENTER = { id: 'center', text: 'Bộ nhớ đệm 🚀' };
const below = (id: string, text: string, more: object = {}) => ({
  id,
  text,
  parent: 'center',
  side: 'right',
  tone: 'blue',
  ...more,
});
const leadingTo = (concept: string) => ({ link: `/concepts/cpt_${concept}`, isNamed: true });

const storeMap = (server: TestServer, stored: readonly object[], more: object = {}) =>
  storeMindmap(
    server,
    { id: ID, drawingId: 'drw_map', name: 'Caching' },
    [CENTER, ...stored],
    more,
  );
async function openMap(page: Page, id = ID): Promise<void> {
  await visit(page, `/boards/${id}`);
  await expect(branches(page).first()).toBeVisible();
  await expect(mode(page, 'Edit')).toBeChecked();
}
async function storedBranches(server: TestServer): Promise<Record<string, unknown>[]> {
  const { content } = await readStored(server, 'drawings', 'drw_map');
  const { scene } = JSON.parse(String(content)) as {
    scene: { branches: Record<string, unknown>[] };
  };
  return scene.branches;
}
async function newBoard(page: Page, name: string): Promise<void> {
  await visit(page, '/boards');
  await page.getByRole('button', { name: 'New board' }).click();
  await page.getByRole('textbox', { name: 'Board name' }).fill(name);
  await page.getByRole('radio', { name: 'Mindmap' }).click();
  await page.getByRole('textbox', { name: 'Board name' }).press('Enter');
  await expect(words(page, name)).toBeVisible();
  await expect(mode(page, 'Edit')).toBeChecked();
}

test.describe('a board that is a mindmap', () => {
  test('grows with the keyboard, and is still there after a reload', async ({ page }) => {
    await newBoard(page, 'Học Redis 🚀');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Bộ nhớ đệm');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Eviction');
    await page.keyboard.press('Enter');
    // At once: a key that is too fast must not mean something else on the page, such as a new concept.
    await page.keyboard.press('Enter');
    await page.keyboard.type('cache-aside');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('second line');
    await page.keyboard.press('Enter');
    await expect(branches(page)).toHaveCount(4);
    await expect(branch(page, 'Eviction')).toBeVisible();

    // A letter replaces what is there, and Escape gives it back.
    await page.keyboard.press('ArrowUp');
    await page.keyboard.type('g b');
    await page.keyboard.press('Escape');
    await expect(words(page, 'Eviction')).toBeVisible();
    await expect(page).toHaveURL(/\/boards\/brd_/);

    await page.keyboard.press('Delete');
    await expect(words(page, 'Eviction')).toHaveCount(0);
    await page.keyboard.press('Control+z');
    await expect(words(page, 'Eviction')).toBeVisible();
    await reload(page);
    await expect(branches(page)).toHaveCount(4);
    await expect(map(page).getByText('second line')).toBeVisible();

    await sidebar(page).getByRole('link', { name: 'Boards', exact: true }).click();
    const row = page.getByRole('row', { name: /Học Redis/ });
    await expect(row.getByRole('img', { name: 'Mindmap' })).toBeVisible();
  });

  test('has every letter although the page is closed in the middle of a word', async ({
    page,
    context,
  }) => {
    await newBoard(page, 'Unfinished');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Chưa xo');
    await waitUntilSaved(page);
    const address = page.url();
    await page.close();
    const next = await context.newPage();
    await next.goto(address);
    await expect(words(next, 'Chưa xo')).toBeVisible();
  });

  test('stays where it was put, until it is sorted', async ({ page, server }) => {
    await storeMap(server, [
      below('a', 'Redis'),
      below('a1', 'Sets', { parent: 'a' }),
      below('b', 'Queue', { side: 'left' }),
    ]);
    await openMap(page);
    await expect(sort(page)).toBeDisabled();
    const [redis, queue] = [await placeOf(page, 'Redis'), await placeOf(page, 'Queue')];
    const from = await middleOf(branch(page, 'Redis'));
    await drag(page, from, { x: from.x + 60, y: from.y - 220 });
    await expect.poll(() => placeOf(page, 'Redis')).not.toBe(redis);
    expect(await placeOf(page, 'Queue')).toBe(queue);
    const moved = [await placeOf(page, 'Redis'), await placeOf(page, 'Sets')];

    // What is new comes where there is room, and nothing moves for it.
    await page.keyboard.press('Tab');
    await page.keyboard.type('Hashes');
    await page.keyboard.press('Enter');
    expect([await placeOf(page, 'Redis'), await placeOf(page, 'Sets')]).toEqual(moved);

    // Without a branch, wherever somebody clicks twice.
    const canvas = (await map(page).boundingBox())!;
    await page.mouse.dblclick(canvas.x + 200, canvas.y + 600);
    await page.keyboard.type('Loose');
    await page.keyboard.press('Enter');
    await reload(page);
    await expect(words(page, 'Loose')).toBeVisible();
    expect([await placeOf(page, 'Redis'), await placeOf(page, 'Sets')]).toEqual(moved);

    await sort(page).click();
    await expect(sort(page)).toBeDisabled();
    await expect.poll(() => placeOf(page, 'Queue')).toBe(queue);
    await expect(branches(page)).toHaveCount(6);
    await page.keyboard.press('Control+z');
    await expect(sort(page)).toBeEnabled();
    await expect.poll(() => placeOf(page, 'Redis')).toBe(moved[0]);
  });

  test('a branch is dragged onto another one with what is below it', async ({ page, server }) => {
    await storeMap(server, [
      below('a', 'Redis'),
      below('a1', 'Sets', { parent: 'a' }),
      below('b', 'Queue', { side: 'left' }),
    ]);
    await openMap(page);
    await drag(page, await middleOf(branch(page, 'Redis')), await middleOf(branch(page, 'Queue')));
    await waitUntilSaved(page);
    const stored = await storedBranches(server);
    expect(stored.map(({ id, parent }) => [id, parent])).toEqual([
      ['center', undefined],
      ['b', 'center'],
      ['a', 'b'],
      ['a1', 'a'],
    ]);
    await expect(sort(page)).toBeDisabled();
  });

  test('is not changed by looking at it', async ({ page, server }) => {
    await storeMap(server, [
      below('a', 'An old name', leadingTo('redis-cluster')),
      below('b', 'Kept', { parent: 'gone' }),
    ]);
    const before = await readStored(server, 'drawings', 'drw_map');
    const board = await readStored(server, 'boards', ID);
    await openMap(page);
    await expect(words(page, 'Redis Cluster')).toBeVisible();
    await expect(words(page, 'Kept')).toBeVisible();
    await branch(page, 'Kept').dblclick();
    await page.keyboard.press('Escape');
    await branch(page, 'Redis Cluster').click();
    await page.keyboard.press('Escape');
    await sidebar(page).getByRole('link', { name: 'Knowledge', exact: true }).click();
    await waitUntilSaved(page);
    const after = await readStored(server, 'drawings', 'drw_map');
    expect(after['content']).toEqual(before['content']);
    expect(await readStored(server, 'boards', ID)).toEqual(board);
  });

  test('keys and menus do what they say, wherever the focus was before', async ({
    page,
    server,
  }) => {
    await storeMap(server, [below('a', 'Redis'), below('a1', 'Sets', { parent: 'a' })]);
    await openMap(page);
    // Without a selection, letters are not for the rest of the app.
    await map(page).focus();
    await page.keyboard.type('cg b');
    await expect(page.getByRole('combobox')).toHaveCount(0);
    await expect(page).toHaveURL(/brd_map/);

    await branch(page, 'Redis').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Add branch below it' }).click();
    await expect(field(page)).toBeFocused();
    await page.keyboard.type('From the menu');
    await page.keyboard.press('Enter');
    await expect(words(page, 'From the menu')).toBeVisible();

    await branch(page, 'Redis').click();
    await page.getByRole('button', { name: 'Fold', exact: true }).first().click();
    await expect(words(page, 'Sets')).toHaveCount(0);
    await page.keyboard.press('Control+z');
    await expect(words(page, 'Sets')).toBeVisible();

    await branch(page, 'Redis').click();
    await bar(page).getByRole('button', { name: 'Connect' }).click();
    await expect(page.getByText('Click the branch to connect with')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByText('Click the branch to connect with')).toHaveCount(0);
    await branch(page, 'Redis').click();
    await bar(page).getByRole('button', { name: 'Lead to…' }).click();
    await page.keyboard.type('Redis Cluster');
    await page.keyboard.press('Enter');
    await bar(page).getByRole('button', { name: 'Remove link' }).click();
    await page.keyboard.press('Tab');
    await page.keyboard.type('Right below');
    await page.keyboard.press('Enter');
    await expect(words(page, 'Right below')).toBeVisible();
    await expect(branches(page)).toHaveCount(5);
  });

  test('takes a list from another program, and gives one back', async ({ page, server }) => {
    await storeMap(server, []);
    await openMap(page);
    await branch(page, 'Bộ nhớ đệm 🚀').click();
    await page.evaluate(() =>
      navigator.clipboard.writeText('- Redis\n    - Sets\n    - Hashes\n- Memcached'),
    );
    await page.keyboard.press('Control+v');
    await expect(branches(page)).toHaveCount(5);
    await branch(page, 'Redis').click();
    await page.keyboard.press('Control+x');
    await expect(branches(page)).toHaveCount(2);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      '- Redis\n  - Sets\n  - Hashes',
    );
    await branch(page, 'Memcached').click();
    await page.keyboard.press('Control+v');
    await expect(branches(page)).toHaveCount(5);
    await waitUntilSaved(page);
    const [redis, memcached] = ['Redis', 'Memcached'].map((text) => ({ text }));
    const stored = await storedBranches(server);
    expect(stored.find(({ text }) => text === redis!.text)?.['parent']).toBe(
      stored.find(({ text }) => text === memcached!.text)?.['id'],
    );
  });
});

test.describe('branches and the knowledge', () => {
  test('a branch leads to a concept, and is called what that is called now', async ({
    page,
    server,
  }) => {
    await storeMap(server, [below('a', 'My own words'), below('b', 'Hash Slots')]);
    await openMap(page);
    await branch(page, 'My own words').click();
    await bar(page).getByRole('button', { name: 'Lead to…' }).click();
    await page.keyboard.type('Redis Cluster');
    await page.keyboard.press('Enter');
    // Nobody changes what he has written.
    await expect(words(page, 'My own words')).toBeVisible();
    await bar(page).getByRole('button', { name: 'Redis Cluster' }).click();
    const panel = page.getByRole('complementary', { name: 'Concept' });
    await expect(panel.getByRole('textbox', { name: 'Title' })).toHaveValue('Redis Cluster');

    await branch(page, 'My own words').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Show its title' }).click();
    await expect(words(page, 'Redis Cluster')).toBeVisible();
    await waitUntilSaved(page);
    await saveElsewhere(server, 'concepts', 'cpt_redis-cluster', (concept) => ({
      ...concept,
      title: 'Cụm Redis',
    }));
    await page.reload();
    await expect(words(page, 'Cụm Redis')).toBeVisible();
  });

  test('“@” in a new branch finds a concept, and the board is mentioned there', async ({
    page,
    server,
  }) => {
    await storeMap(server, []);
    await openMap(page);
    await page.keyboard.press('Tab');
    await page.keyboard.press('@');
    await page.keyboard.type('Redis Sentinel');
    await page.keyboard.press('Enter');
    await expect(words(page, 'Redis Sentinel')).toBeVisible();
    // Going away without a choice leaves nothing behind.
    await page.keyboard.press('Tab');
    await page.keyboard.press('@');
    await page.keyboard.press('Escape');
    await expect(branches(page)).toHaveCount(2);
    await waitUntilSaved(page);
    await page.goto('/concepts/cpt_redis-sentinel');
    await expect(page.getByRole('main').getByRole('link', { name: 'Caching' })).toBeVisible();
  });

  test('a branch is no connection, and connections appear by themselves', async ({
    page,
    server,
  }) => {
    await storeMap(server, [
      below('a', '', leadingTo('redis-cluster')),
      below('b', '', leadingTo('redis-hash-slots')),
      below('c', '', { ...leadingTo('kafka'), side: 'left' }),
    ]);
    const count = async () => {
      const { connections } = await server.request<{ connections: unknown[] }>(
        'GET',
        '/concepts/cpt_kafka?include=connections',
      );
      return connections.length;
    };
    const before = await count();
    await openMap(page);
    await expect(line(page, 'uses')).toHaveCount(1);
    // Onto the concept that it is connected with: the words are on the branch now.
    await drag(
      page,
      await middleOf(branch(page, 'Hash Slots')),
      await middleOf(branch(page, 'Redis Cluster')),
    );
    await expect(line(page, 'uses')).toHaveCount(0);
    await expect(label(page, 'uses')).toBeVisible();
    // And onto one that it has nothing to do with: nothing new is connected.
    await drag(
      page,
      await middleOf(branch(page, 'Apache Kafka')),
      await middleOf(branch(page, 'Redis Cluster')),
    );
    await waitUntilSaved(page);
    expect(await count()).toBe(before);
    const stored = await storedBranches(server);
    expect(stored.map(({ id, parent }) => [id, parent])).toEqual([
      ['center', undefined],
      ['a', 'center'],
      ['b', 'a'],
      ['c', 'a'],
    ]);

    await branch(page, 'Apache Kafka').click();
    await bar(page).getByRole('button', { name: 'Connect' }).click();
    await branch(page, 'Redis Cluster').click();
    await page.getByRole('menuitem', { name: 'depends on' }).click();
    // As it reads from the branch above.
    await expect(label(page, 'required by')).toBeVisible();
    await waitUntilSaved(page);
    expect(await count()).toBe(before + 1);

    // Undo takes back what was done last, wherever that is stored.
    await map(page).focus();
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await expect(label(page, 'required by')).toHaveCount(0);
    await waitUntilSaved(page);
    expect(await count()).toBe(before);
    await expect(branches(page)).toHaveCount(4);

    await page.getByRole('button', { name: 'Connections between concepts' }).click();
    await expect(label(page, 'uses')).toHaveCount(0);
    await reload(page);
    await expect(branch(page, 'Hash Slots')).toBeVisible();
    await expect(label(page, 'uses')).toHaveCount(0);
  });

  test('adds what a concept is connected with', async ({ page, server }) => {
    await storeMap(server, [below('a', '', leadingTo('redis-cluster'))]);
    await openMap(page);
    await branch(page, 'Redis Cluster').click();
    await bar(page).getByRole('button', { name: 'Related…' }).click();
    for (const title of ['Hash Slots', 'Redis Failover']) {
      await page.keyboard.type(title);
      await page.keyboard.press('Enter');
      await expect(words(page, title)).toBeVisible();
      await page.keyboard.press('Control+a');
    }
    await page.keyboard.press('Escape');
    await expect(branches(page)).toHaveCount(4);
  });
});

test.describe('a mindmap in a text', () => {
  test('is written over the text, shown in it, and belongs to it alone', async ({ page }) => {
    await visit(page, '/concepts/cpt_redis-functions');
    await page.locator('.bn-editor').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('/mindmap');
    await page.getByRole('option', { name: /Mindmap/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Mindmap' });
    await expect(field(page)).toBeFocused();
    await page.keyboard.type('Ý chính');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Nhánh 1');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(picture(page).getByText('Nhánh 1')).toBeVisible();
    await reload(page);
    await expect(picture(page).getByText('Ý chính')).toBeVisible();

    await page.getByRole('button', { name: 'Duplicate drawing' }).focus();
    await page.keyboard.press('Enter');
    await expect(picture(page)).toHaveCount(2);
    await page
      .getByRole('button', { name: /^Open mindmap/ })
      .last()
      .click();
    await branch(page, 'Nhánh 1').click();
    await page.keyboard.press('Delete');
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(picture(page).getByText('Nhánh 1')).toHaveCount(1);
  });

  test('has a picture for backups, with what is folded away', async ({ page, server }) => {
    await storeMap(server, [
      below('a', 'Redis & <Sets>', { isFolded: true }),
      below('b', 'Ẩn đi\u00a0🚀', { parent: 'a' }),
      below('c', '', leadingTo('redis-cluster')),
    ]);
    const pictures: string[] = [];
    await page.exposeFunction('notePicture', (svg: string) => pictures.push(svg));
    await page.addInitScript(() => {
      const { notePicture } = window as unknown as { notePicture: (svg: string) => void };
      const send = window.fetch;
      window.fetch = (input, init) => {
        const body = init?.body;
        if (body instanceof Blob) {
          void body.text().then((text) => text.startsWith('<svg') && notePicture(text));
        }
        return send(input, init);
      };
    });
    await openMap(page);
    await expect(words(page, 'Ẩn đi 🚀')).toHaveCount(0);
    // It is made when he goes away.
    await sidebar(page).getByRole('link', { name: 'Knowledge', exact: true }).click();
    await expect.poll(() => pictures.length).toBeGreaterThan(0);
    const [svg = ''] = pictures;
    for (const text of ['Redis &amp; &lt;Sets&gt;', 'Ẩn đi\u00a0🚀', 'Redis Cluster']) {
      expect(svg).toContain(text);
    }
    expect(svg).not.toContain('var(');
    // Every program can show it: it is complete on its own.
    const width = await page.evaluate(async (source) => {
      const image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
      await image.decode();
      return image.naturalWidth;
    }, svg);
    expect(width).toBeGreaterThan(200);
  });

  test('works in the Wiki, where only lines are drawn between branches', async ({ page }) => {
    await visit(page, '/wiki');
    await sidebar(page).getByRole('link', { name: 'Wiki', exact: true }).click();
    for (const name of ['Gateway', 'Chat']) {
      await visit(page, '/wiki');
      await sidebar(page).getByRole('link', { name: 'Wiki', exact: true }).click();
      await page.getByRole('button', { name: 'New wiki' }).first().click();
      await expect(page.getByRole('combobox')).toBeFocused();
      await page.keyboard.type(name);
      await page.keyboard.press('Enter');
      await expect(page).toHaveTitle(new RegExp(name));
    }
    await page.getByRole('main').locator('.bn-editor').first().click();
    await page.keyboard.type('/mindmap');
    await page.getByRole('option', { name: /Mindmap/ }).click();
    await expect(field(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('@');
    await page.keyboard.type('Gateway');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.press('@');
    await page.keyboard.type('Chat');
    await page.keyboard.press('Enter');
    await branch(page, 'Chat').click();
    await expect(bar(page).getByRole('button', { name: 'Related…' })).toHaveCount(0);
    await bar(page).getByRole('button', { name: 'Connect' }).click();
    await branch(page, 'Gateway').click();
    await page.getByRole('textbox', { name: 'Words on the line' }).fill('đi qua');
    await page.keyboard.press('Enter');
    await expect(line(page, 'đi qua')).toHaveCount(1);
    await page.getByRole('button', { name: 'Done' }).click();
    await waitUntilSaved(page);
    await page.reload();
    await expect(picture(page).getByText('Gateway')).toBeVisible();
  });
});

test.describe('a mindmap in several places', () => {
  test('is written in one tab, and looked at in the other one', async ({
    page,
    context,
    server,
  }) => {
    await storeMap(server, [
      below('a', 'Redis'),
      below('a1', 'Sets', { parent: 'a' }),
      below('c', '', leadingTo('redis-cluster')),
    ]);
    await openMap(page);
    const other = await context.newPage();
    await visit(other, `/boards/${ID}`);
    await expect(words(other, 'Redis')).toBeVisible();
    await expect(mode(other, 'View')).toBeChecked();
    await map(other).focus();
    await other.keyboard.press('Tab');
    await expect(branches(other)).toHaveCount(4);
    // Closing a branch is no change here.
    await branch(other, 'Redis').hover();
    await other.getByRole('button', { name: 'Fold', exact: true }).click();
    await expect(words(other, 'Sets')).toHaveCount(0);
    await branch(other, 'Redis Cluster').click();
    await expect(other.getByRole('complementary', { name: 'Concept' })).toBeVisible();
    await expect(words(page, 'Sets')).toBeVisible();

    await branch(page, 'Redis').click();
    await page.keyboard.press('Tab');
    await page.keyboard.type('Từ tab kia');
    await page.keyboard.press('Enter');
    await waitUntilSaved(page);
    await other.bringToFront();
    await other.getByRole('button', { name: /^Unfold/ }).click();
    await expect(words(other, 'Từ tab kia')).toBeVisible();
  });

  test('keeps both versions when two computers have changed it without a connection', async ({
    page,
    context,
    server,
  }) => {
    await storeMap(server, [below('a', 'Redis')]);
    await openMap(page);
    await context.setOffline(true);
    await branch(page, 'Redis').click();
    await page.keyboard.press('Tab');
    await page.keyboard.type('Here');
    await page.keyboard.press('Enter');
    await expect(words(page, 'Here')).toBeVisible();
    const there = [CENTER, below('a', 'Redis'), below('x', 'There')];
    await saveElsewhere(server, 'drawings', 'drw_map', ({ createdAt }) => ({
      ...mindmapWith('drw_map', there),
      createdAt,
    }));
    await context.setOffline(false);
    await waitUntilSaved(page);
    const { content, conflicts } = await readStored(server, 'drawings', 'drw_map');
    const all = `${String(content)}${String(conflicts)}`;
    expect(all).toContain('Here');
    expect(all).toContain('There');
  });
});

test('the buttons of a branch stay on the canvas in a small window, beside an open concept', async ({
  page,
  server,
}) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await storeMap(server, [
    below('a', 'Một câu rất dài không có dấu xuống dòng nào cả và vẫn phải đọc được'),
    below('b', '', { ...leadingTo('redis-cluster'), side: 'left' }),
  ]);
  await openMap(page);
  await branch(page, 'Redis Cluster').click();
  await bar(page).getByRole('button', { name: 'Redis Cluster' }).click();
  await expect(page.getByRole('complementary', { name: 'Concept' })).toBeVisible();
  const canvas = (await map(page).boundingBox())!;
  await branch(page, 'Redis Cluster').click();
  const box = (await bar(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(canvas.x);
  expect(box.x + box.width).toBeLessThanOrEqual(canvas.x + canvas.width);
});
