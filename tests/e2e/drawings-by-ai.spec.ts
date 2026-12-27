import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { Page } from '@playwright/test';
import {
  canvas,
  drawBox,
  finish,
  insertDrawing,
  open,
  openEditor,
  pasteImage,
  picture,
  waitForCanvas,
} from './canvas';
import { drag, expect, test, visit, waitUntilSaved } from './fixtures';
import type { TestServer } from './server.ts';
import { readStored } from './stored';

// Chrome reports an event listener inside of Excalidraw that it does not allow. It is harmless.
test.use({
  allowErrors: /unload is not allowed/,
  permissions: ['clipboard-read', 'clipboard-write'],
});

type Place = [x: number, y: number];
interface Element {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  points?: Place[];
  containerId?: string | null;
  index?: string;
}

const CONCEPT = 'cpt_redis-functions';
const QUEUE = [
  { id: 'queue', kind: 'box', words: 'Cũ 🐢', color: 'blue' },
  { id: 'worker', kind: 'ellipse', words: 'Người xử lý' },
  { id: 'takes', kind: 'arrow', from: 'queue', to: 'worker', words: 'lấy việc' },
];

/** A real client, as AIs use it. */
async function connectAi(server: TestServer) {
  const client = new Client({ name: 'test', version: '1' });
  const headers = { Authorization: `Bearer ${await server.createKey('write')}` };
  await client.connect(
    new StreamableHTTPClientTransport(new URL('/mcp', server.url), { requestInit: { headers } }),
  );
  const call = async (name: string, input: object) => {
    const { content, isError } = await client.callTool({ name, arguments: { ...input } });
    const [first] = content;
    const text = first?.type === 'text' ? first.text : '';
    if (isError) throw new Error(text);
    return JSON.parse(text) as { id: string; text: string; metadata: { version: string } };
  };
  const fetch = (id: string) => call('fetch', { id });
  return {
    /** Reads it before, as an AI has to that changes something. */
    save: async ({ id, ...drawing }: { id?: string; [field: string]: unknown }) => {
      const known = id && { id, version: (await fetch(id)).metadata.version };
      return call('save_drawing', { job: 'Hàng đợi', ...known, ...drawing });
    },
    /** Its elements, each of them on a line of its own. */
    read: async (id: string) =>
      (await fetch(id)).text
        .split('\n')
        .filter((line) => line.startsWith('{'))
        .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

async function readElements(server: TestServer, id: string): Promise<Element[]> {
  const { scene } = JSON.parse(String((await readStored(server, 'drawings', id))['content']));
  return (scene as { elements: Element[] }).elements;
}

/** Notes at every change of the page when a picture shows other words than its drawing has. */
async function watchPictures(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const wrong: string[] = [];
    const look = () => {
      for (const button of document.querySelectorAll('[data-picture-of]')) {
        const [, svg] = button.querySelector('img')?.src.split('base64,') ?? [];
        if (!svg) continue;
        const shown = new TextDecoder().decode(
          Uint8Array.from(atob(svg), (character) => character.codePointAt(0)!),
        );
        const drawn = button.getAttribute('aria-label')!;
        for (const words of ['Cũ', 'Mới']) {
          if (shown.includes(words) !== drawn.includes(words)) wrong.push(`${words}: ${drawn}`);
        }
      }
    };
    Object.assign(window, { wrong });
    new MutationObserver(look).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
    });
  });
  return () => page.evaluate(() => (window as unknown as { wrong: string[] }).wrong);
}

/** A page asks the server when the user comes back to it, and every half a minute. */
const comeBack = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));

test('what an AI draws appears in open pages, and never with the picture from before', async ({
  page,
  context,
  browser,
  server,
}) => {
  const elsewhere = await browser.newContext({ baseURL: server.url });
  await elsewhere.addCookies(await context.cookies());
  const pages = [page, await context.newPage(), await elsewhere.newPage()];
  const wrong = await Promise.all(pages.map(watchPictures));
  for (const one of pages) await visit(one, `/concepts/${CONCEPT}`);
  const network = await elsewhere.newCDPSession(pages[2]!);
  await network.send('Network.enable');
  await network.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 400,
    downloadThroughput: 50_000,
    uploadThroughput: 50_000,
  });

  const ai = await connectAi(server);
  const { id } = await ai.save({ into: CONCEPT, elements: QUEUE });
  for (const one of pages) {
    await comeBack(one);
    await expect(open(one, 'Cũ 🐢')).toBeVisible();
    await expect(picture(one)).toBeVisible({ timeout: 20_000 });
  }

  const known = { id: 'queue', words: 'Mới 🐇' };
  await ai.save({ id, elements: [known, { id: 'more', kind: 'box', words: 'Nhật ký' }] });
  await Promise.all(pages.map(comeBack));
  for (const one of pages) {
    await expect(open(one, 'Mới 🐇')).toBeVisible();
    await expect(picture(one)).toBeVisible({ timeout: 20_000 });
  }
  for (const read of wrong) expect(await read()).toEqual([]);
  await page.reload();
  await expect(picture(page)).toBeVisible();
  expect(await wrong[0]!()).toEqual([]);
  await elsewhere.close();
});

test('words and arrows follow what the user moves in a drawing of an AI', async ({
  page,
  server,
}) => {
  const ai = await connectAi(server);
  const caption = 'Ai lấy việc từ hàng đợi';
  const { id } = await ai.save({ into: CONCEPT, caption, elements: QUEUE });
  await visit(page, `/concepts/${CONCEPT}`);
  const before = await readElements(server, id);
  await open(page, caption).click();
  await waitForCanvas(page);

  // It opens with the middle of the drawing in the middle of the canvas.
  const shapes = before.filter(({ type }) => type === 'rectangle' || type === 'ellipse');
  const [queue, worker] = shapes as [Element, Element];
  const area = (await canvas(page).locator('canvas.interactive').boundingBox())!;
  const from = {
    x: area.x + area.width / 2,
    y: area.y + area.height / 2 - (worker.y + worker.height - queue.y - queue.height) / 2,
  };
  await drag(page, from, { x: from.x + 200, y: from.y + 50 });
  await finish(page);
  await waitUntilSaved(page);

  const after = new Map((await readElements(server, id)).map((element) => [element.id, element]));
  const moved = after.get('queue')!;
  expect(moved.x - queue.x).toBeGreaterThan(150);
  const words = before.find(({ containerId }) => containerId === 'queue')!;
  expect(after.get(words.id)!.x - words.x).toBeCloseTo(moved.x - queue.x, 3);
  expect(after.get(words.id)!.y - words.y).toBeCloseTo(moved.y - queue.y, 3);
  const arrow = after.get('takes')!;
  const ends = [arrow.points![0]!, arrow.points!.at(-1)!].map(([x, y]) => [
    arrow.x + x,
    arrow.y + y,
  ]);
  for (const [index, shape] of [moved, after.get('worker')!].entries()) {
    const [x, y] = ends[index] as Place;
    expect(x).toBeGreaterThan(shape.x - 10);
    expect(x).toBeLessThan(shape.x + shape.width + 10);
    expect(y).toBeGreaterThan(shape.y - 10);
    expect(y).toBeLessThan(shape.y + shape.height + 10);
  }
});

test('an AI changes one thing in a drawing by hand, and nothing else', async ({ page, server }) => {
  await openEditor(page);
  await insertDrawing(page);
  await drawBox(page, 400, 'Cũ');
  await pasteImage(page);
  // The app offers no pen, but what was drawn with one elsewhere can be pasted.
  const stroke = {
    id: 'stroke',
    type: 'freedraw',
    x: 0,
    y: 0,
    width: 90,
    height: 30,
    points: [[0, 0], [30, 30], [90, 5]],
    pressures: [0.2, 0.7, 0.4],
    strokeColor: '#e03131',
    strokeWidth: 4,
    groupIds: ['mine'],
  }; // prettier-ignore
  await page.evaluate(
    (text) => navigator.clipboard.writeText(text),
    JSON.stringify({ type: 'excalidraw/clipboard', elements: [stroke], files: {} }),
  );
  await page.mouse.move(1000, 650);
  await page.keyboard.press('Control+v');
  await expect(canvas(page).getByTestId('strokeWidth-thin')).toBeVisible();
  await finish(page);
  await waitUntilSaved(page);
  const id = (await page.locator('[data-picture-of]').getAttribute('data-picture-of'))!;
  const before = await readElements(server, id);
  expect(before.map(({ type }) => type)).toEqual(['rectangle', 'text', 'image', 'freedraw']);

  const ai = await connectAi(server);
  const read = await ai.read(id);
  expect(read.map(({ kind }) => kind)).toEqual(['box', 'image', 'freehand']);
  const [box] = read;
  await ai.save({ id, elements: [{ id: box!['id'], words: 'Mới' }] });
  const after = await readElements(server, id);
  expect(after.slice(2)).toEqual(before.slice(2));
  const same = ({ x, y, width, height, index }: Element) => ({ x, y, width, height, index });
  expect(same(after[0]!)).toEqual(same(before[0]!));

  await comeBack(page);
  await expect(open(page, 'Mới')).toBeVisible();
  await expect(picture(page)).toBeVisible();
  const svg = await picture(page).evaluate(async (image) =>
    (await fetch((image as HTMLImageElement).src)).text(),
  );
  expect(svg).toContain('Mới');
  expect(svg).toContain('<image');
});

test('an AI and the user change a drawing at the same time, and nothing is lost', async ({
  page,
  server,
}) => {
  const ai = await connectAi(server);
  const { id } = await ai.save({ into: CONCEPT, elements: QUEUE });
  await visit(page, `/concepts/${CONCEPT}`);
  await open(page, 'Cũ 🐢').click();
  await waitForCanvas(page);
  // Who only looks at it gets what is new.
  await ai.save({ id, elements: [{ id: 'queue', words: 'Mới 🐇' }] });
  await comeBack(page);
  await expect.poll(() => readStored(server, 'drawings', id)).toMatchObject({ conflicts: '[]' });
  await expect(open(page, 'Mới 🐇')).toBeAttached();
  await page.waitForTimeout(500);

  await drawBox(page, 900, 'Của tôi');
  await ai.save({ id, elements: [{ id: 'worker', words: 'Của AI' }] });
  await finish(page);
  await waitUntilSaved(page);
  const stored = await readStored(server, 'drawings', id);
  expect(stored['plainText']).toContain('Mới 🐇');
  expect(stored['plainText']).toContain('Của tôi');
  const [other] = JSON.parse(String(stored['conflicts'])) as object[];
  expect(JSON.stringify(other)).toContain('Của AI');

  await open(page, 'Mới 🐇').click();
  await waitForCanvas(page);
  await page.getByRole('button', { name: 'Show the other version' }).click();
  await finish(page);
  await expect(page.locator('[data-picture-of]')).toHaveAccessibleName(/Của AI/);
});

test('the user takes back what an AI has drawn, and has the right picture each time', async ({
  page,
  server,
}) => {
  const wrong = await watchPictures(page);
  await openEditor(page);
  await insertDrawing(page);
  await drawBox(page, 500, 'Cũ');
  await finish(page);
  await expect(picture(page)).toBeVisible();
  await waitUntilSaved(page);
  const id = (await page.locator('[data-picture-of]').getAttribute('data-picture-of'))!;
  const before = await readElements(server, id);
  const ai = await connectAi(server);
  const [box] = await ai.read(id);
  await ai.save({ id, elements: [{ id: box!['id'], words: 'Mới' }] });
  await comeBack(page);
  await expect(open(page, 'Mới')).toBeVisible();
  await expect(picture(page)).toBeVisible();

  await page.getByRole('button', { name: 'Concept actions' }).click();
  await page.getByRole('menuitem', { name: 'Version history…' }).click();
  const history = page.getByRole('dialog', { name: 'Version history' });
  await history.getByRole('tab', { name: 'Drawings' }).click();
  await history.getByRole('list', { name: 'Versions' }).getByRole('button').nth(1).click();
  await history.getByRole('button', { name: 'Restore this version' }).click();
  await expect(open(page, 'Cũ')).toBeVisible();
  await expect(picture(page)).toBeVisible();
  await waitUntilSaved(page);
  expect(await readElements(server, id)).toEqual(before);

  await page.getByRole('button', { name: 'Undo' }).last().click();
  await expect(open(page, 'Mới')).toBeVisible();
  await expect(picture(page)).toBeVisible();
  expect(await wrong()).toEqual([]);
});
