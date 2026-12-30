import type { Page } from '@playwright/test';
import { drawBox } from './canvas';
import { pageEditor, panelEditor } from './editors';
import { expect, reload, sidebar, test, visit, waitUntilSaved } from './fixtures';
import { readStored } from './stored';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const panel = (page: Page, type: 'Concept' | 'Question' = 'Concept') =>
  page.getByRole('complementary', { name: type });
const title = (page: Page) => panel(page).getByRole('textbox', { name: 'Title' });
const notFound = (page: Page) => page.getByText('There is no page at this address');
const switcher = (page: Page) => page.getByRole('group', { name: 'Workspace' });
const entries = (page: Page) => page.evaluate(() => window.history.length);

async function paste(page: Page, text: string): Promise<void> {
  await page.evaluate((copied) => navigator.clipboard.writeText(copied), text);
  await page.keyboard.press('Control+v');
}

test('an address from before leads to the same place under /main, and Back works', async ({
  page,
}) => {
  await visit(page, '/');
  await expect(page).toHaveURL('/main/knowledge');
  await visit(page, '/boards');
  await expect(page).toHaveURL('/main/boards');
  await visit(page, '/questions/qst_redis-05?peek=concept:cpt_redis&x=%C3%A1#ghi-chú');
  await expect(page).toHaveURL(
    '/main/questions/qst_redis-05?peek=concept:cpt_redis&x=%C3%A1#ghi-chú',
  );
  await expect(title(page)).toHaveValue('Redis');

  await page.goBack();
  await expect(page).toHaveURL('/main/boards');
  await page.goBack();
  await expect(page).toHaveURL('/main/knowledge');
  await page.goForward();
  await expect(page).toHaveURL('/main/boards');
});

test('a tab that was open before the update goes back to places from before', async ({ page }) => {
  await visit(page, '/main/knowledge');
  const before = await entries(page);
  // The version from before has made these entries without loading a page.
  await page.evaluate(() => {
    window.history.pushState(null, '', '/concepts/cpt_redis?peek=question:qst_redis-05');
    window.history.pushState(null, '', '/boards');
  });
  await page.reload();
  await expect(page).toHaveURL('/main/boards');
  await expect(page.getByRole('grid', { name: 'Boards' })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL('/main/concepts/cpt_redis?peek=question:qst_redis-05');
  await expect(page.getByLabel('Title')).toHaveValue('Redis');
  await expect(panel(page, 'Question')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/main/knowledge');
  expect(await entries(page)).toBe(before + 2);
});

test('an address that does not exist says so, and stays', async ({ page }) => {
  for (const [given, shown] of [
    ['/main/made-up?x=y', '/main/made-up?x=y'],
    ['/main/main/knowledge', '/main/main/knowledge'],
    ['/mainland', '/main/mainland'],
    ['/draft/main', '/draft/main'],
  ] as const) {
    await page.goto(given);
    await expect(notFound(page), given).toBeVisible();
    await expect(page).toHaveURL(shown);
  }
  // It is still the app, which leads on from there.
  await switcher(page).getByRole('link', { name: 'Main' }).click();
  await expect(page).toHaveURL('/main/knowledge');
});

test('a copied link opens the same thing wherever it is pasted, and is stored as links always were', async ({
  page,
  context,
  server,
}) => {
  await visit(page, '/main/concepts/cpt_redis-cluster');
  await page.getByRole('button', { name: 'Concept actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Copy link' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(`${server.url}/main/concepts/cpt_redis-cluster`);

  // In a text, where the words stay as they were pasted.
  await visit(page, '/main/concepts/cpt_redis-functions');
  await pageEditor(page).click();
  await page.keyboard.type('See ');
  await paste(page, copied);
  await page.keyboard.type(' first');
  await waitUntilSaved(page);
  const { documentId } = await readStored(server, 'concepts', 'cpt_redis-functions');
  const { blocks } = await readStored(server, 'documents', String(documentId));
  const link = pageEditor(page).getByRole('link');
  await expect(link).toHaveText(copied);
  expect(JSON.parse(String(blocks))[0].content[1]).toMatchObject({
    type: 'link',
    href: `${server.url}/concepts/cpt_redis-cluster`,
    content: [{ text: copied }],
  });

  await link.click();
  await expect(title(page)).toHaveValue('Redis Cluster');
  await expect(page).toHaveURL('/main/concepts/cpt_redis-functions?peek=concept:cpt_redis-cluster');
  await panel(page).getByRole('tab', { name: 'Mentioned in 1' }).click();
  await expect(panel(page).getByRole('listitem')).toHaveText([/^Redis Functions/]);

  // Its address has no /main any more, and leads there nevertheless.
  await reload(page);
  const opened = context.waitForEvent('page');
  await link.click({ modifiers: ['Control'] });
  await expect(await opened).toHaveURL('/main/concepts/cpt_redis-cluster');
});

test.describe('in a drawing', () => {
  // Chrome reports an event listener inside of Excalidraw that it does not allow. It is harmless.
  test.use({ allowErrors: /unload is not allowed/ });

  test('a link with /main opens the concept, and is stored without it', async ({
    page,
    server,
  }) => {
    await page.goto('/main/boards');
    await page.getByRole('button', { name: 'New board' }).click();
    await page.getByRole('textbox', { name: 'Board name' }).fill('Bảng');
    await page.getByRole('radio', { name: 'Drawing' }).click();
    await page.getByRole('textbox', { name: 'Board name' }).press('Enter');
    await expect(page.getByRole('radio', { name: 'Edit', exact: true })).toBeChecked();
    await expect(page.locator('.excalidraw .LoadingMessage')).toHaveCount(0);
    await drawBox(page, 700, 'Cache');
    const shape = {
      id: 'linked',
      type: 'rectangle',
      x: 0,
      y: 0,
      width: 240,
      height: 120,
      backgroundColor: '#ffc9c9',
      link: `${server.url}/main/concepts/cpt_redis`,
    };
    await page.mouse.move(700, 650);
    await paste(
      page,
      JSON.stringify({ type: 'excalidraw/clipboard', elements: [shape], files: {} }),
    );
    await waitUntilSaved(page);
    const id = new URL(page.url()).pathname.split('/').at(-1)!;
    const { drawingIds } = await readStored(server, 'boards', id);
    const linksOf = async () => {
      const { content } = await readStored(server, 'drawings', (drawingIds as string[])[0]!);
      const { elements } = JSON.parse(String(content)).scene as { elements: { link?: string }[] };
      return elements.flatMap(({ link }) => link ?? []);
    };
    await expect.poll(linksOf).toEqual([`${server.url}/concepts/cpt_redis`]);

    await page.getByRole('radio', { name: 'View', exact: true }).click();
    await page.mouse.click(700, 650);
    await expect(title(page)).toHaveValue('Redis');
    expect(new URL(page.url()).pathname).toBe(`/main/boards/${id}`);
  });
});

test('the workspaces stay separate, and each remembers its place, also one from before', async ({
  page,
  context,
  server,
}) => {
  const { id } = await server.inDraft.request<{ id: string }>('POST', '/concepts', {
    title: 'Ý tưởng 💡',
    document: {
      markdown: `[Main](/main/concepts/cpt_redis) and [again](${server.url}/concepts/cpt_redis)`,
    },
  });
  await visit(page, `/draft/concepts/${id}`);
  await expect(page).toHaveURL(`/draft/concepts/${id}`);
  // Neither is looked for in Draft, and both open where they belong.
  for (const name of ['Main', 'again']) {
    const opened = context.waitForEvent('page');
    await pageEditor(page).getByRole('link', { name }).click();
    const other = await opened;
    await expect(other).toHaveURL('/main/concepts/cpt_redis');
    await expect(other.getByLabel('Title')).toHaveValue('Redis');
    await other.close();
  }

  await page.evaluate(() => sessionStorage.setItem('haostudy:place:main', '/boards?x=y#z'));
  await switcher(page).getByRole('link', { name: 'Main' }).click();
  await expect(page).toHaveURL('/main/boards?x=y#z');
  await sidebar(page).getByRole('link', { name: 'Questions', exact: true }).click();
  await switcher(page).getByRole('link', { name: 'Draft' }).click();
  await expect(page).toHaveURL(`/draft/concepts/${id}`);
  await switcher(page).getByRole('link', { name: 'Main' }).click();
  await expect(page).toHaveURL('/main/questions');

  // A link to Draft in the main workspace stays one to Draft.
  await visit(page, '/main/concepts/cpt_redis-functions');
  await pageEditor(page).click();
  await paste(page, `${server.url}/draft/concepts/${id}`);
  await waitUntilSaved(page);
  const opened = context.waitForEvent('page');
  await pageEditor(page).getByRole('link').click();
  await expect(await opened).toHaveURL(`/draft/concepts/${id}`);
  await expect(panelEditor(page)).toHaveCount(0);
});
