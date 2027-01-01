import type { Page } from '@playwright/test';
import { drawBox, finish, insertDrawing, openEditor } from './canvas';
import { pageEditor, panelEditor } from './editors';
import {
  expect,
  panel,
  reload,
  sidebar,
  test,
  visit,
  waitUntilSaved,
  workspaceLink,
} from './fixtures';
import { readStored } from './stored';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const title = (page: Page) => panel(page).getByRole('textbox', { name: 'Name' });
const notFound = (page: Page) => page.getByText('There is no page at this address');

async function paste(page: Page, text: string): Promise<void> {
  await page.evaluate((copied) => navigator.clipboard.writeText(copied), text);
  await page.keyboard.press('Control+v');
}

test('an address without a workspace leads to the same place in Tech, and Back works', async ({
  page,
}) => {
  await visit(page, '/trash');
  await expect(page).toHaveURL('/tech/trash');
  await visit(page, '/concepts/cpt_cache?peek=concept:cpt_raft&x=%C3%A1#ghi-chú');
  await expect(page).toHaveURL('/tech/concepts/cpt_cache?peek=concept:cpt_raft&x=%C3%A1#ghi-chú');
  await expect(title(page)).toHaveText('Raft');
  await page.goBack();
  await expect(page).toHaveURL('/tech/trash');
  await page.goForward();
  await expect(title(page)).toHaveText('Raft');
});

test('addresses of the workspaces from before lead to the ones that have taken their place', async ({
  page,
}) => {
  for (const [given, shown] of [
    ['/main/boards/brd_1?x=y', /\/tech(\/folders\/fol_everything)?$/],
    ['/wiki/concepts/cpt_1', /\/tech(\/folders\/fol_everything)?$/],
    ['/draft/knowledge#a', /\/life(\/folders\/fol_everything)?$/],
  ] as const) {
    await visit(page, given);
    await expect(page).toHaveURL(shown);
  }
});

test('an address that does not exist says so, and stays', async ({ page }) => {
  for (const [given, shown] of [
    ['/tech/made-up?x=y', '/tech/made-up?x=y'],
    ['/tech/tech/trash', '/tech/tech/trash'],
    ['/mainland', '/tech/mainland'],
    ['/life/tech', '/life/tech'],
  ] as const) {
    await page.goto(given);
    await expect(notFound(page), given).toBeVisible();
    await expect(page).toHaveURL(shown);
  }
  // It is still the app, which leads on from there.
  await (await workspaceLink(page, 'Tech')).click();
  await expect(page).toHaveURL(/\/tech/);
  await expect(page.getByRole('grid')).toBeVisible();
});

test('a copied link opens the same thing wherever it is pasted, and stays as it was pasted', async ({
  page,
  context,
  server,
}) => {
  await visit(page, '/tech/concepts/cpt_idempotency-key');
  await page.getByRole('button', { name: 'Concept actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Copy link' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(`${server.url}/tech/concepts/cpt_idempotency-key`);

  // In a text, where the words stay as they were pasted.
  await visit(page, '/tech/concepts/cpt_raft');
  await pageEditor(page).click();
  await page.keyboard.type('See ');
  await paste(page, copied);
  await page.keyboard.type(' first');
  await waitUntilSaved(page);
  const { documentId } = await readStored(server, 'concepts', 'cpt_raft');
  const { blocks } = await readStored(server, 'documents', String(documentId));
  const link = pageEditor(page).getByRole('link');
  await expect(link).toHaveText(copied);
  expect(JSON.parse(String(blocks))[0].content[1]).toMatchObject({
    type: 'link',
    href: copied,
    content: [{ text: copied }],
  });

  await link.click();
  await expect(title(page)).toHaveText('Idempotency key');
  await expect(page).toHaveURL('/tech/concepts/cpt_raft?peek=concept:cpt_idempotency-key');
  const places = panel(page).getByRole('region', { name: 'Appears in' });
  await expect(places.getByRole('link', { name: 'Raft' })).toBeVisible();

  await reload(page);
  const opened = context.waitForEvent('page');
  await link.click({ modifiers: ['Control'] });
  await expect(await opened).toHaveURL('/tech/concepts/cpt_idempotency-key');
});

test.describe('in a drawing', () => {
  // Chrome reports an event listener inside of Excalidraw that it does not allow. It is harmless.
  test.use({ allowErrors: /unload is not allowed/ });

  test('a link leads to its concept, which knows where it stands', async ({ page, server }) => {
    await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 700, 'Cache');
    const shape = {
      id: 'linked',
      type: 'rectangle',
      x: 0,
      y: 0,
      width: 240,
      height: 120,
      backgroundColor: '#ffc9c9',
      link: `${server.url}/tech/concepts/cpt_cache`,
    };
    await page.mouse.move(700, 650);
    await paste(
      page,
      JSON.stringify({ type: 'excalidraw/clipboard', elements: [shape], files: {} }),
    );
    await finish(page);
    await waitUntilSaved(page);
    await visit(page, '/concepts/cpt_cache');
    const places = page.getByRole('region', { name: 'Appears in' });
    await expect(places.getByRole('link', { name: 'Raft' })).toBeVisible();
  });
});

test('the workspaces stay separate, and each remembers its place', async ({
  page,
  context,
  server,
}) => {
  const { id } = await server.inLife.request<{ id: string }>('POST', '/concepts', {
    title: 'Ý tưởng 💡',
    document: { markdown: '[Tech](/tech/concepts/cpt_cache)' },
  });
  await visit(page, `/life/concepts/${id}`);
  // It is not looked for in Life, and opens where it belongs.
  const opened = context.waitForEvent('page');
  await pageEditor(page).getByRole('link', { name: 'Tech' }).click();
  const other = await opened;
  await expect(other).toHaveURL('/tech/concepts/cpt_cache');
  await expect(other.getByRole('textbox', { name: 'Name' })).toHaveText('Cache');
  await other.close();

  await (await workspaceLink(page, 'Tech')).click();
  await sidebar(page).getByRole('link', { name: 'Trash' }).click();
  await (await workspaceLink(page, 'Life')).click();
  await expect(page).toHaveURL(`/life/concepts/${id}`);
  await (await workspaceLink(page, 'Tech')).click();
  await expect(page).toHaveURL('/tech/trash');

  // A link to Life in Tech stays one to Life.
  await visit(page, '/tech/concepts/cpt_raft');
  await pageEditor(page).click();
  await paste(page, `${server.url}/life/concepts/${id}`);
  await waitUntilSaved(page);
  const again = context.waitForEvent('page');
  await pageEditor(page).getByRole('link').click();
  await expect(await again).toHaveURL(`/life/concepts/${id}`);
  await expect(panelEditor(page)).toHaveCount(0);
});
