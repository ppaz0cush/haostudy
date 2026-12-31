import type { Page } from '@playwright/test';
import type { Drawn } from '../../server/testing/scene.ts';
import { comeBack, connectAi } from './ai';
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
import { expect, test, visit, waitUntilSaved } from './fixtures';
import type { TestServer } from './server.ts';
import { drawInText, readStored, redraw, saveElsewhere } from './stored';

// Chrome reports an event listener inside of Excalidraw that it does not allow. It is harmless.
test.use({
  allowErrors: /unload is not allowed/,
  permissions: ['clipboard-read', 'clipboard-write'],
});

const CONCEPT = 'cpt_redis-functions';
const ID = 'drw_queue';
/** A queue, with these words for its two shapes. */
const queue = (first: string, second = 'Người xử lý'): Drawn[] => [
  { id: 'queue', words: first, colors: ['#1971c2', '#a5d8ff'] },
  { id: 'worker', type: 'ellipse', words: second, y: 200 },
  { id: 'takes', type: 'arrow', from: 'queue', to: 'worker', x: 100, y: 85, width: 0, height: 110 },
];

async function readElements(server: TestServer, id: string): Promise<{ type: string }[]> {
  const { scene } = JSON.parse(String((await readStored(server, 'drawings', id))['content']));
  return (scene as { elements: { type: string }[] }).elements;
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

test('what is drawn elsewhere appears in open pages, and never with the picture from before', async ({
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
  // The rest of the app loads in the background, which would have to share the slow connection with what is tested here.
  await expect
    .poll(() =>
      pages[2]!.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .map((one) => one.name)
          .join(),
      ),
    )
    .toMatch(/\/mindmap-[^,]*\.js/);
  await pages[2]!.waitForLoadState('networkidle');
  const network = await elsewhere.newCDPSession(pages[2]!);
  await network.send('Network.enable');
  await network.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 400,
    downloadThroughput: 50_000,
    uploadThroughput: 50_000,
  });

  await drawInText(server, { id: ID, into: CONCEPT }, queue('Cũ 🐢'));
  for (const one of pages) {
    await comeBack(one);
    await expect(open(one, 'Cũ 🐢')).toBeVisible();
    await expect(picture(one)).toBeVisible({ timeout: 20_000 });
  }

  await redraw(server, ID, [...queue('Mới 🐇'), { id: 'more', words: 'Nhật ký', x: 300 }]);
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

test('an AI sees what he has drawn by hand, and cannot change it', async ({ page, server }) => {
  await openEditor(page);
  await insertDrawing(page);
  await drawBox(page, 400, 'Hàng đợi');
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

  const ai = await connectAi(server, 'ChatGPT');
  const { text } = await ai<{ text: string }>('fetch', { id });
  const seen = text.split('\n').filter((line) => line.startsWith('{'));
  const elements = seen.map((line) => JSON.parse(line) as { kind: string; words?: string });
  expect(elements.map(({ kind }) => kind)).toEqual(['box', 'image', 'freehand']);
  expect(elements[0]!.words).toBe('Hàng đợi');
  // ChatGPT still knows this tool from before.
  const change = ai('save_drawing', { job: 'Vẽ', id, elements: [{ id: 'new', kind: 'box' }] });
  await expect(change).rejects.toThrow(/Only the user .* draws/);
  expect(await readElements(server, id)).toEqual(before);
  // Only the copy of the app for development has it, and never what is built.
  await expect(ai('draw', { job: 'Draw', shapes: [] })).rejects.toThrow('Unknown tool: draw');
});

test('two computers change a drawing at the same time, and nothing is lost', async ({
  page,
  server,
}) => {
  await drawInText(server, { id: ID, into: CONCEPT }, queue('Cũ 🐢'));
  await visit(page, `/concepts/${CONCEPT}`);
  await open(page, 'Cũ 🐢').click();
  await waitForCanvas(page);
  // Who only looks at it gets what is new.
  await redraw(server, ID, queue('Mới 🐇'));
  await comeBack(page);
  await expect.poll(() => readStored(server, 'drawings', ID)).toMatchObject({ conflicts: '[]' });
  await expect(open(page, 'Mới 🐇')).toBeAttached();
  await page.waitForTimeout(500);

  await drawBox(page, 900, 'Ở đây');
  await redraw(server, ID, queue('Mới 🐇', 'Ở nơi khác'));
  await finish(page);
  await waitUntilSaved(page);
  const stored = await readStored(server, 'drawings', ID);
  expect(stored['plainText']).toContain('Mới 🐇');
  expect(stored['plainText']).toContain('Ở đây');
  const [other] = JSON.parse(String(stored['conflicts'])) as object[];
  expect(JSON.stringify(other)).toContain('Ở nơi khác');

  await open(page, 'Mới 🐇').click();
  await waitForCanvas(page);
  await page.getByRole('button', { name: 'Show the other version' }).click();
  await finish(page);
  await expect(page.locator('[data-picture-of]')).toHaveAccessibleName(/Ở nơi khác/);
});

test('what arrives while the canvas is still loading is on it, and is not drawn over', async ({
  page,
  server,
}) => {
  await drawInText(server, { id: ID, into: CONCEPT }, queue('Cũ 🐢'));
  await visit(page, `/concepts/${CONCEPT}`);
  await expect(picture(page)).toBeVisible();
  // As with large images: the answer of the server is there first.
  let isAsked = false;
  await page.route(/\/assets\/en-[^/]+\.js$/, async (route) => {
    isAsked = true;
    await expect(open(page, 'Mới 🐇')).toBeAttached();
    await route.continue();
  });
  await redraw(server, ID, queue('Mới 🐇'));
  await open(page, 'Cũ 🐢').click();
  await waitForCanvas(page);
  expect(isAsked).toBe(true);
  await drawBox(page, 900, 'Ở đây');
  await finish(page);
  await waitUntilSaved(page);
  const { plainText, conflicts } = await readStored(server, 'drawings', ID);
  expect(plainText).toContain('Mới 🐇');
  expect(plainText).toContain('Ở đây');
  expect(conflicts).toBe('[]');
});

test('what arrives while he writes into a text waits until he is done', async ({
  page,
  server,
}) => {
  await openEditor(page);
  await insertDrawing(page);
  const field = page.locator('.excalidraw-wysiwyg');
  const openText = async (words: string) => {
    await page.mouse.dblclick(620, 400);
    await expect(field).toHaveValue(words);
  };
  await page.keyboard.press('t');
  await page.mouse.click(600, 400);
  await page.keyboard.type('Bộ nhớ');
  await page.keyboard.press('Escape');
  // Excalidraw has measured the first letters before their font was there, and corrects that when the text is opened again.
  await page.waitForFunction(() => document.fonts.check('20px Nunito', 'Bộ nhớ'));
  await openText('Bộ nhớ');
  await page.keyboard.press('Escape');
  await waitUntilSaved(page);
  const id = (await page.locator('[data-picture-of]').getAttribute('data-picture-of'))!;
  const changeElsewhere = async (from: string, to: string) => {
    await saveElsewhere(server, 'drawings', id, (drawing) => ({
      ...drawing,
      content: String(drawing['content']).replaceAll(from, to),
      plainText: to,
      preview: null,
    }));
    await comeBack(page);
  };

  // Who only looks into it does not put back what was there before.
  await openText('Bộ nhớ');
  await changeElsewhere('Bộ nhớ', 'Bộ nhớ đệm');
  await expect(open(page, 'Bộ nhớ đệm')).toBeAttached();
  await page.keyboard.press('Escape');
  await openText('Bộ nhớ đệm');

  // Who changes it keeps both.
  await page.keyboard.press('End');
  await page.keyboard.type(' của tôi');
  await changeElsewhere('Bộ nhớ đệm', 'Bộ nhớ đệm L1');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Show the other version' })).toBeVisible();
  await finish(page);
  await waitUntilSaved(page);
  const { plainText, conflicts } = await readStored(server, 'drawings', id);
  expect(plainText).toBe('Bộ nhớ đệm của tôi');
  expect(conflicts).toContain('Bộ nhớ đệm L1');
});

test('a very small picture opens with a click, and not one of its buttons', async ({
  page,
  server,
}) => {
  await drawInText(server, { id: ID, into: CONCEPT }, [{ id: 'one', type: 'text', words: 'L1' }]);
  await visit(page, `/concepts/${CONCEPT}`);
  await expect(picture(page)).toBeVisible();
  await open(page, 'L1').click();
  await waitForCanvas(page);
});

test('an earlier version comes back with the right picture each time', async ({ page, server }) => {
  const wrong = await watchPictures(page);
  await openEditor(page);
  await insertDrawing(page);
  await drawBox(page, 500, 'Cũ');
  await finish(page);
  await expect(picture(page)).toBeVisible();
  await waitUntilSaved(page);
  const id = (await page.locator('[data-picture-of]').getAttribute('data-picture-of'))!;
  const before = await readElements(server, id);
  await redraw(server, id, queue('Mới'));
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
