import type { Locator, Page } from '@playwright/test';
import {
  centerOf,
  drag,
  expect,
  positionOnBoard,
  reload,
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
const placeOf = (page: Page, text: string) => positionOnBoard(branch(page, text));
const sort = (page: Page) => page.getByRole('button', { name: 'Sort', exact: true });
const line = (page: Page, text: string) =>
  map(page).locator('.map-grab', { has: page.locator('title', { hasText: text }) });
const label = (page: Page, text: string) => map(page).locator('.map-label', { hasText: text });
const picture = (scope: Page | Locator) => scope.locator('.doc-drawing');

/** Where it comes to rest: branches glide to their places. */
async function middleOf(locator: Locator): Promise<{ x: number; y: number }> {
  await locator.evaluate(async (element) => {
    const gliding = () => element.closest('.mindmap')!.getAnimations({ subtree: true });
    while (gliding().length > 0)
      await Promise.allSettled(gliding().map(({ finished }) => finished));
  });
  return centerOf(locator);
}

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
    { id: 'cpt_map', drawingId: 'drw_map', title: 'Caching' },
    [CENTER, ...stored],
    more,
  );
async function openMap(page: Page): Promise<void> {
  await visit(page, '/concepts/cpt_map?drawing=drw_map');
  await expect(branches(page).first()).toBeVisible();
}
const done = (page: Page) => page.getByRole('button', { name: 'Done', exact: true }).click();
async function storedBranches(server: TestServer): Promise<Record<string, unknown>[]> {
  const { content } = await readStored(server, 'drawings', 'drw_map');
  const { scene } = JSON.parse(String(content)) as {
    scene: { branches: Record<string, unknown>[] };
  };
  return scene.branches;
}
async function newMindmap(page: Page, name: string): Promise<void> {
  await visit(page, '/folders/fol_everything');
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Mindmap' }).click();
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await expect(words(page, name)).toBeVisible();
}

test.describe('a mindmap', () => {
  test('grows with the keyboard, and is still there after a reload', async ({ page }) => {
    await newMindmap(page, 'Học Redis 🚀');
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
    await expect(page).toHaveURL(/drawing=drw_/);

    await page.keyboard.press('Delete');
    await expect(words(page, 'Eviction')).toHaveCount(0);
    await page.keyboard.press('Control+z');
    await expect(words(page, 'Eviction')).toBeVisible();
    await reload(page);
    await expect(branches(page)).toHaveCount(4);
    await expect(map(page).getByText('second line')).toBeVisible();
  });

  test('has every letter although the page is closed in the middle of a word', async ({
    page,
    context,
  }) => {
    await newMindmap(page, 'Unfinished');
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
      below('a', 'An old name', leadingTo('idempotency-key')),
      below('b', 'Kept', { parent: 'gone' }),
    ]);
    const before = await readStored(server, 'drawings', 'drw_map');
    const concept = await readStored(server, 'concepts', 'cpt_map');
    await openMap(page);
    await expect(words(page, 'Idempotency key')).toBeVisible();
    await expect(words(page, 'Kept')).toBeVisible();
    await branch(page, 'Kept').dblclick();
    await page.keyboard.press('Escape');
    await branch(page, 'Idempotency key').click();
    await page.keyboard.press('Escape');
    await done(page);
    await waitUntilSaved(page);
    const after = await readStored(server, 'drawings', 'drw_map');
    expect(after['content']).toEqual(before['content']);
    expect(await readStored(server, 'concepts', 'cpt_map')).toEqual(concept);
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
    await expect(page).toHaveURL(/cpt_map/);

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
    await bar(page).getByRole('button', { name: 'Point to a concept' }).click();
    await page.keyboard.type('Idempotency key');
    await page.keyboard.press('Enter');
    await bar(page).getByRole('button', { name: 'Take off the concept' }).click();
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
    await storeMap(server, [below('a', 'My own words')]);
    await openMap(page);
    await branch(page, 'My own words').click();
    await bar(page).getByRole('button', { name: 'Point to a concept' }).click();
    await page.keyboard.type('Idempotency key');
    await page.keyboard.press('Enter');
    // Nobody changes what he has written.
    await expect(words(page, 'My own words')).toBeVisible();
    await branch(page, 'My own words').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Show its title' }).click();
    await expect(words(page, 'Idempotency key')).toBeVisible();
    await waitUntilSaved(page);
    await saveElsewhere(server, 'concepts', 'cpt_idempotency-key', (concept) => ({
      ...concept,
      title: 'Khóa một lần',
    }));
    await page.reload();
    await expect(words(page, 'Khóa một lần')).toBeVisible();
    await branch(page, 'Khóa một lần').click();
    await bar(page).getByRole('button', { name: 'Khóa một lần' }).click();
    await expect(page.getByRole('textbox', { name: 'Name' }).last()).toHaveText('Khóa một lần');
  });

  test('“@” in a new branch finds a concept, and the mindmap is named there', async ({
    page,
    server,
  }) => {
    await storeMap(server, []);
    await openMap(page);
    await page.keyboard.press('Tab');
    await page.keyboard.press('@');
    await page.keyboard.type('Bloom filter');
    await page.keyboard.press('Enter');
    await expect(words(page, 'Bloom filter')).toBeVisible();
    // Going away without a choice leaves nothing behind.
    await page.keyboard.press('Tab');
    await page.keyboard.press('@');
    await page.keyboard.press('Escape');
    await expect(branches(page)).toHaveCount(2);
    await waitUntilSaved(page);
    await page.goto('/concepts/cpt_bloom-filter');
    const places = page.getByRole('region', { name: 'Appears in' });
    await expect(places.getByRole('link', { name: 'Caching' })).toBeVisible();
  });

  test('a branch is no line, and lines appear by themselves', async ({ page, server }) => {
    await storeMap(server, [
      below('a', '', leadingTo('api-server')),
      below('b', '', leadingTo('etcd')),
      below('c', '', { ...leadingTo('kafka-partition'), side: 'left' }),
    ]);
    const count = async () => {
      const path = '/concepts/cpt_kafka-partition?include=lines';
      return (await server.request<{ lines: unknown[] }>('GET', path)).lines.length;
    };
    const before = await count();
    await openMap(page);
    await expect(line(page, 'uses')).toHaveCount(1);
    // Onto the concept that it is connected with: the words are on the branch now.
    await drag(
      page,
      await middleOf(branch(page, 'etcd')),
      await middleOf(branch(page, 'API server')),
    );
    await expect(line(page, 'uses')).toHaveCount(0);
    await expect(label(page, 'uses')).toBeVisible();
    // And onto one that it has nothing to do with: nothing new is connected.
    await drag(
      page,
      await middleOf(branch(page, 'Partition')),
      await middleOf(branch(page, 'API server')),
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

    await branch(page, 'Partition').click();
    await bar(page).getByRole('button', { name: 'Connect' }).click();
    await branch(page, 'API server').click();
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

    await page.getByRole('button', { name: 'Lines between concepts' }).click();
    await expect(label(page, 'uses')).toHaveCount(0);
    await reload(page);
    await expect(branch(page, 'etcd')).toBeVisible();
    await expect(label(page, 'uses')).toHaveCount(0);
  });

  test('adds what a concept is connected with', async ({ page, server }) => {
    await storeMap(server, [below('a', '', leadingTo('api-server'))]);
    await openMap(page);
    await branch(page, 'API server').click();
    await bar(page).getByRole('button', { name: 'Related…' }).click();
    for (const title of ['etcd', 'Scheduler']) {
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
    await visit(page, '/concepts/cpt_raft');
    await page.locator('.bn-editor').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('/mindmap');
    await page.getByRole('option', { name: /Mindmap/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Drawing', exact: true });
    // Its middle is called like the page.
    await expect(words(page, 'Raft')).toBeVisible();
    await page.keyboard.press('Tab');
    await page.keyboard.type('Nhánh 1');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(picture(page).getByText('Nhánh 1')).toBeVisible();
    await reload(page);
    await expect(picture(page).getByText('Nhánh 1')).toBeVisible();

    await page.getByRole('button', { name: 'Duplicate drawing' }).focus();
    await page.keyboard.press('Enter');
    await expect(picture(page)).toHaveCount(2);
    await page
      .getByRole('button', { name: /^Open mindmap/ })
      .last()
      .click();
    await branch(page, 'Nhánh 1').click();
    await page.keyboard.press('Delete');
    await done(page);
    await expect(picture(page).getByText('Nhánh 1')).toHaveCount(1);
  });

  test('has a picture for backups, with what is folded away', async ({ page, server }) => {
    await storeMap(server, [
      below('a', 'Redis & <Sets>', { isFolded: true }),
      below('b', 'Ẩn đi\u00a0🚀', { parent: 'a' }),
      below('c', '', leadingTo('idempotency-key')),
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
    await done(page);
    await expect.poll(() => pictures.length).toBeGreaterThan(0);
    const [svg = ''] = pictures;
    for (const text of ['Redis &amp; &lt;Sets&gt;', 'Ẩn đi\u00a0🚀', 'Idempotency key']) {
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

  test('connects two branches without a concept by a line that is only drawn', async ({ page }) => {
    await visit(page, '/concepts/cpt_raft');
    await page.locator('.bn-editor').click();
    await page.keyboard.type('/mindmap');
    await page.getByRole('option', { name: /Mindmap/ }).click();
    // Its middle is called like the page.
    await expect(words(page, 'Raft')).toBeVisible();
    await page.keyboard.press('Tab');
    await page.keyboard.type('Gateway');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Chat');
    await page.keyboard.press('Enter');
    await branch(page, 'Chat').click();
    await expect(bar(page).getByRole('button', { name: 'Related…' })).toHaveCount(0);
    await bar(page).getByRole('button', { name: 'Connect' }).click();
    await branch(page, 'Gateway').click();
    await page.getByRole('textbox', { name: 'Words on the line' }).fill('đi qua');
    await page.keyboard.press('Enter');
    await expect(line(page, 'đi qua')).toHaveCount(1);
    await done(page);
    await waitUntilSaved(page);
    await page.reload();
    await expect(picture(page).getByText('Gateway')).toBeVisible();
  });
});

test.describe('a mindmap in several places', () => {
  // What is still being loaded when the connection goes.
  test.use({ allowErrors: /ERR_INTERNET_DISCONNECTED/ });
  test('has what both computers have added without a connection', async ({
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
    expect(content).toContain('Here');
    expect(content).toContain('There');
    expect(conflicts).toBe('[]');
  });
});

test('the buttons of a branch stay on the canvas in a small window', async ({ page, server }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await storeMap(server, [
    below('a', 'Một câu rất dài không có dấu xuống dòng nào cả và vẫn phải đọc được'),
    below('b', '', { ...leadingTo('idempotency-key'), side: 'left' }),
  ]);
  await openMap(page);
  const canvas = (await map(page).boundingBox())!;
  for (const text of [
    'Idempotency key',
    'Một câu rất dài không có dấu xuống dòng nào cả và vẫn phải đọc được',
  ]) {
    await branch(page, text).click();
    const box = (await bar(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(canvas.x);
    expect(box.x + box.width).toBeLessThanOrEqual(canvas.x + canvas.width);
  }
});
