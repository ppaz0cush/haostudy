import type { Page } from '@playwright/test';
import { comeBack, connectAi, entry } from './ai';
import { pasteImage } from './canvas';
import { pageEditor, panelEditor } from './editors';
import {
  emptySpot,
  expect,
  node,
  nodeNamed,
  openBoard,
  reload,
  sidebar,
  test,
  visit,
  waitUntilSaved,
} from './fixtures';
import type { Elsewhere } from './server';
import { createElsewhere, drawBoard, readStored } from './stored';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const switcher = (page: Page) => page.getByRole('group', { name: 'Workspace' });
const goTo = (page: Page, workspace: 'Main' | 'Draft') =>
  switcher(page).getByRole('link', { name: workspace }).click();
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const grid = (page: Page, name: 'Concepts' | 'Boards') => page.getByRole('grid', { name });
/** In the table of Draft, which is short enough to be shown completely. */
const concepts = (page: Page) => grid(page, 'Concepts').getByRole('row').getByRole('link');
/** Without those that are archived. */
const inMain = (page: Page, count = 535) => page.getByText(`${count} concepts`, { exact: true });
const panel = (page: Page) => page.getByRole('complementary', { name: 'Concept' });
const notice = (page: Page, name: string) => page.getByRole('dialog', { name });
const cleaning = (page: Page) => page.getByRole('dialog', { name: 'Clean up Draft' });

async function search(page: Page, text: string): Promise<void> {
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Search' }).fill(text);
}

const dates = { createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z' };
const shared = { ...dates, description: '', topicIds: [], subpageIds: [], datesSetAt: null };
const concept = (key: string, title: string, priority = 'medium') => ({
  ...shared,
  id: `cpt_${key}`,
  title,
  priority,
  status: 'new',
  documentId: null,
  archivedAt: null,
});
const board = (key: string, name: string, priority: string) => ({
  ...shared,
  id: `brd_${key}`,
  name,
  priority,
  hiddenRelationshipIds: [],
  drawingIds: [],
});
const place = (boardKey: string, conceptKey: string, x: number) => ({
  ...dates,
  id: `nod_${boardKey}-${conceptKey}`,
  boardId: `brd_${boardKey}`,
  conceptId: `cpt_${conceptKey}`,
  x,
  y: 0,
  width: 160,
  height: 48,
  shape: 'rectangle',
  color: null,
  frameId: null,
});

/** What he could have after a week: two boards that matter, one of them drawn, another one, and single ideas. */
async function fillDraft(draft: Elsewhere): Promise<void> {
  await createElsewhere(
    draft,
    'concepts',
    concept('interest', 'Lãi suất'),
    concept('inflation', 'Lạm phát'),
    concept('bond', 'Trái phiếu'),
    concept('fund', 'Quỹ dự phòng', 'high'),
    concept('risk', 'Rủi ro'),
    concept('coffee', 'Cà phê ☕'),
  );
  await createElsewhere(
    draft,
    'boards',
    board('money', 'Tài chính cá nhân', 'high'),
    board('odd', 'Nháp linh tinh', 'low'),
  );
  await createElsewhere(
    draft,
    'boardNodes',
    place('money', 'interest', 0),
    place('money', 'inflation', 240),
    place('odd', 'inflation', 0),
    place('odd', 'risk', 240),
  );
  const shape = { id: 'shape', words: 'Nợ', link: '/concepts/cpt_bond' };
  await drawBoard(draft, { id: 'brd_flow', name: 'Dòng tiền', priority: 'high' }, [shape]);
}
const STAY = ['Lãi suất', 'Lạm phát', 'Quỹ dự phòng', 'Trái phiếu'];

test('the switcher leads to an empty workspace without questions, and back to the same place', async ({
  page,
}) => {
  await visit(page, '/knowledge?peek=concept:cpt_redis');
  await expect(switcher(page).getByRole('link', { name: 'Main' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await goTo(page, 'Draft');
  await expect(page).toHaveURL('/draft/knowledge');
  await expect(page).toHaveTitle(/Draft/);
  await expect(page.getByText('No concepts yet')).toBeVisible();
  // At the bottom are the icons for AI activity, trash and settings.
  const links = ['Main', 'Draft', 'Render', 'Knowledge', 'Boards', '', '', ''];
  await expect(sidebar(page).getByRole('link')).toHaveText(links);
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('option', { name: 'New concept' })).toBeVisible();
  await expect(page.getByRole('option', { name: /question|revision|practice/i })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.goto('/draft/revision');
  await expect(page.getByText('There is no page at this address')).toBeVisible();

  await page.keyboard.press('g');
  await page.keyboard.press('d');
  await expect(page).toHaveURL('/main/knowledge?peek=concept:cpt_redis');
  await expect(panel(page).getByLabel('Title')).toHaveValue('Redis');
});

test('nothing of one workspace is found in the other', async ({ page, server }) => {
  await fillDraft(server.inDraft);
  await visit(page, '/knowledge');
  await search(page, 'lạm phát');
  await expect(page.getByText('Nothing found for “lạm phát”.')).toBeVisible();
  await page.keyboard.press('Escape');

  await goTo(page, 'Draft');
  await expect(concepts(page)).toHaveCount(6);
  await search(page, 'redis');
  await expect(page.getByText('Nothing found for “redis”.')).toBeVisible();
  await search(page, 'lạm phát');
  await expect(page.getByRole('option', { name: /^Lạm phát/ })).toBeVisible();

  // Not even with the address.
  await page.goto('/draft/concepts/cpt_redis');
  await expect(page.getByText('This concept no longer exists')).toBeVisible();
  await page.goto('/concepts/cpt_interest');
  await expect(page.getByText('This concept no longer exists')).toBeVisible();
});

test('boards, texts and links work as in the main workspace, with addresses of their own', async ({
  page,
  context,
}) => {
  await visit(page, '/draft/boards');
  await button(page, 'New board').first().click();
  await page.keyboard.type('Đầu tư');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/draft\/boards\/brd_/);
  const spot = await emptySpot(page);
  for (const [index, title] of ['Cổ phiếu', 'Cổ tức'].entries()) {
    await page.mouse.dblclick(spot.x - 300 + index * 260, spot.y - 300);
    await page.keyboard.type(title);
    await page.keyboard.press('Enter');
    await expect(nodeNamed(page, title)).toBeVisible();
  }
  await nodeNamed(page, 'Cổ phiếu').click();
  await page.keyboard.press('Enter');
  await panelEditor(page).click();
  await page.keyboard.type('Trả @cổ tức');
  await page.getByRole('listbox', { name: 'Link to' }).getByRole('option').first().click();
  await page.keyboard.type(' mỗi năm');
  await reload(page);

  const link = panelEditor(page).getByRole('link', { name: 'Cổ tức' });
  await expect(panelEditor(page)).toContainText('Trả Cổ tức mỗi năm');
  // The button is one of the editor, which knows nothing of workspaces.
  for (const open of [
    () => link.click({ modifiers: ['Control'] }),
    () => link.hover().then(() => button(page, 'Open in new tab').last().click()),
  ]) {
    const opened = context.waitForEvent('page');
    await open();
    await expect(await opened).toHaveURL(/\/draft\/concepts\/cpt_/);
  }
  const other = context.pages().at(-1)!;
  await expect(other.getByLabel('Title')).toHaveValue('Cổ tức');
  await link.click();
  await expect(panel(page).getByLabel('Title')).toHaveValue('Cổ tức');

  await button(other, 'Concept actions').click();
  await other.getByRole('menuitem', { name: 'Copy link' }).click();
  expect(await other.evaluate(() => navigator.clipboard.readText())).toBe(other.url());
});

test('“Mark as High” marks what is on High boards, also on a drawn one, and can be undone', async ({
  page,
  server: { inDraft },
}) => {
  await fillDraft(inDraft);
  const marked = async () => {
    const all = await Promise.all(
      ['interest', 'inflation', 'bond', 'fund', 'risk', 'coffee'].map(
        async (key) => [key, await readStored(inDraft, 'concepts', `cpt_${key}`)] as const,
      ),
    );
    return all.flatMap(([key, { priority }]) => (priority === 'high' ? [key] : []));
  };
  await visit(page, '/draft/knowledge');
  const done = notice(page, 'Marked 3 concepts as High');
  await button(page, 'Mark as High').click();
  await expect(done).toBeVisible();
  await waitUntilSaved(page);
  expect(await marked()).toEqual(['interest', 'inflation', 'bond', 'fund']);
  await done.getByRole('button', { name: 'Undo' }).click();
  await expect(done).toHaveCount(0);
  await waitUntilSaved(page);
  expect(await marked()).toEqual(['fund']);

  await button(page, 'Mark as High').click();
  await expect(done).toBeVisible();
  await button(page, 'Mark as High').click();
  await expect(notice(page, 'Nothing to mark')).toBeVisible();
});

test('“Clean up” shows what goes, keeps what matters, and everything can be brought back', async ({
  page,
  server: { inDraft },
}) => {
  await fillDraft(inDraft);
  await visit(page, '/draft/knowledge');
  await button(page, 'Clean up…').click();
  await expect(cleaning(page).getByRole('list', { name: 'Boards' })).toHaveText('Nháp linh tinh');
  await expect(
    cleaning(page).getByRole('list', { name: 'Concepts' }).getByRole('listitem'),
  ).toHaveText(['Cà phê ☕', 'Rủi ro']);
  await expect(cleaning(page)).toContainText('2 boards and 4 concepts stay');
  await expect(cleaning(page).getByRole('alert')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(concepts(page)).toHaveCount(6);

  await button(page, 'Clean up…').click();
  await cleaning(page).getByRole('button', { name: 'Move to trash' }).click();
  await expect(notice(page, 'Moved 1 board and 2 concepts to the trash')).toBeVisible();
  await reload(page);
  await expect(concepts(page)).toHaveText(STAY);
  await sidebar(page).getByRole('link', { name: 'Boards' }).click();
  await expect(grid(page, 'Boards').getByRole('link')).toHaveText([
    'Dòng tiền',
    'Tài chính cá nhân',
  ]);
  await button(page, 'Clean up…').click();
  await expect(notice(page, 'Nothing to clean up')).toBeVisible();

  await sidebar(page).getByRole('link', { name: 'Trash' }).click();
  await button(page, 'Restore').click();
  await expect(page.getByText('The trash is empty')).toBeVisible();
  await waitUntilSaved(page);
  await openInDraft(page, 'odd');
  await expect(node(page, 'risk')).toBeVisible();

  // Nothing of that has touched the other workspace.
  await goTo(page, 'Main');
  await expect(inMain(page)).toBeVisible();
  await sidebar(page).getByRole('link', { name: 'Trash' }).click();
  await expect(page.getByText('The trash is empty')).toBeVisible();
});

test('“Clean up” warns when nothing would be left, and Enter does not agree then', async ({
  page,
  server: { inDraft },
}) => {
  await createElsewhere(inDraft, 'concepts', concept('coffee', 'Cà phê ☕'));
  await visit(page, '/draft/knowledge');
  await button(page, 'Clean up…').click();
  await expect(cleaning(page).getByRole('alert')).toContainText('That is everything in Draft');
  await expect(cleaning(page).getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(cleaning(page)).toHaveCount(0);
  await expect(concepts(page)).toHaveText(['Cà phê ☕']);
});

async function openInDraft(page: Page, key: string): Promise<void> {
  await page.goto(`/draft/boards/brd_${key}`);
  await expect(page.locator('.react-flow__node').first()).toBeVisible();
}

test('an AI works in the workspace that it was told, and the other one does not notice', async ({
  page,
  context,
  server,
}) => {
  const ai = await connectAi(server, 'ChatGPT');
  await visit(page, '/draft/knowledge');
  const main = await context.newPage();
  await visit(main, '/knowledge');
  const job = 'Giải thích lãi kép';
  const saved = await ai<{ concepts: { url: string }[] }>('save_concepts', {
    workspace: 'draft',
    job,
    concepts: [{ title: 'Lãi kép 📈', markdown: 'Lãi sinh ra lãi' }],
  });
  await comeBack(page);
  await expect(concepts(page)).toHaveText(['Lãi kép 📈']);
  await comeBack(main);
  await expect(inMain(main)).toBeVisible();
  const find = async (workspace: string) =>
    (await ai<{ results: unknown[] }>('search', { workspace, query: 'lãi kép' })).results.length;
  expect([await find('main'), await find('draft')]).toEqual([0, 1]);

  await page.goto(saved.concepts[0]!.url);
  await expect(pageEditor(page)).toHaveText('Lãi sinh ra lãi');
  await sidebar(page).getByRole('link', { name: 'AI activity' }).click();
  await expect(entry(page, job)).toContainText('Added 1 concept');
  await main.goto('/ai-activity');
  await expect(main.getByText('No AI has changed anything yet')).toBeVisible();
});

test('both can be open in two tabs, and what is written in one stays there', async ({
  page,
  context,
}) => {
  await visit(page, '/knowledge');
  const opened = context.waitForEvent('page');
  await switcher(page)
    .getByRole('link', { name: 'Draft' })
    .click({ modifiers: ['Control'] });
  const draft = await opened;
  const second = await context.newPage();
  await visit(second, '/draft/knowledge');
  for (const [tab, title] of [
    [draft, 'Chỉ là nháp'],
    [page, 'Để giữ lại'],
  ] as const) {
    await tab.bringToFront();
    await button(tab, 'New concept').first().click();
    await tab.keyboard.type(title);
    await tab.keyboard.press('Enter');
    await waitUntilSaved(tab);
  }
  // The other tab with the same workspace shows it at once.
  await expect(concepts(second)).toHaveText(['Chỉ là nháp']);
  await visit(page, '/knowledge');
  await expect(inMain(page, 536)).toBeVisible();
  await reload(draft);
  await expect(concepts(draft)).toHaveText(['Chỉ là nháp']);
});

test.describe('with a drawing', () => {
  // Chrome reports an event listener inside of Excalidraw that it does not allow. It is harmless.
  test.use({ allowErrors: /unload is not allowed/ });

  test('images that are still on their way arrive before he gets to the other workspace', async ({
    page,
    server: { inDraft },
  }) => {
    await fillDraft(inDraft);
    // As with a large photo: the canvas has it at once, and gets its content later.
    await page.addInitScript(() => {
      const { readAsDataURL } = FileReader.prototype;
      FileReader.prototype.readAsDataURL = function read(this: FileReader, blob: Blob) {
        setTimeout(() => readAsDataURL.call(this, blob), 1500);
      };
    });
    await page.goto('/draft/boards/brd_flow');
    await page.getByRole('radio', { name: 'Edit', exact: true }).click();
    await expect(page.getByTitle(/^Rectangle/)).toBeVisible();
    await pasteImage(page);
    await goTo(page, 'Main');
    // It shows at once that it was heard.
    await expect(switcher(page).getByRole('link', { name: 'Main' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page).toHaveURL('/main/knowledge');
    const { content } = await readStored(inDraft, 'drawings', 'drw_brd_flow');
    const { scene, files } = JSON.parse(String(content));
    expect(scene.elements).toContainEqual(
      expect.objectContaining({ type: 'image', fileId: Object.keys(files)[0] }),
    );

    // A picture in a text comes from another website, which takes its time.
    await page.route('https://slow.example/**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const headers = { 'access-control-allow-origin': '*' };
      await route.fulfill({ path: 'public/icon-192.png', headers });
    });
    await page.goto('/draft/concepts/cpt_interest');
    await pageEditor(page).click();
    await pageEditor(page).evaluate((element) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData(
        'text/html',
        '<p>Biểu đồ</p><img src="https://slow.example/chart.png">',
      );
      const options = { bubbles: true, cancelable: true, clipboardData };
      element.dispatchEvent(new ClipboardEvent('paste', options));
    });
    await expect(pageEditor(page)).toContainText('Biểu đồ');
    await goTo(page, 'Main');
    await expect(page).toHaveURL('/main/knowledge');
    const { documentId } = await readStored(inDraft, 'concepts', 'cpt_interest');
    const { blocks } = await readStored(inDraft, 'documents', String(documentId));
    expect(String(blocks)).toContain('attachment:att_');
  });
});

test('a backup of Draft brings back Draft, and cannot replace the main workspace', async ({
  page,
  server: { inDraft },
}) => {
  await fillDraft(inDraft);
  await visit(page, '/draft/settings/data');
  const started = page.waitForEvent('download');
  await button(page, 'Download').click();
  const backup = await started;
  expect(backup.suggestedFilename()).toMatch(/^haostudy-draft-.*\.zip$/);
  await createElsewhere(inDraft, 'concepts', concept('later', 'Written later'));

  await page.goto('/settings/data');
  await page.getByLabel('Backup file').setInputFiles(await backup.path());
  await expect(page.getByText('This backup is from Draft. Go there to restore it.')).toBeVisible();
  await page.goto('/draft/settings/data');
  await expect(page.getByText('7 concepts, 0 connections, 3 boards')).toBeVisible();
  await page.getByLabel('Backup file').setInputFiles(await backup.path());
  await button(page, 'Restore backup').click();
  await expect(page.getByText('6 concepts, 0 connections, 3 boards')).toBeVisible();
  await page.goto('/knowledge');
  await expect(inMain(page)).toBeVisible();
});

test('the kinds of connection are shared, and say so in both workspaces', async ({
  page,
  context,
  server: { inDraft },
}) => {
  await fillDraft(inDraft);
  await createElsewhere(inDraft, 'relationships', {
    ...dates,
    id: 'rel_draft',
    sourceId: 'cpt_interest',
    targetId: 'cpt_inflation',
    typeId: 'rlt_uses',
    directed: true,
    label: '',
  });
  const draft = await context.newPage();
  await visit(page, '/main/settings/relationships');
  await visit(draft, '/draft/settings/relationships');
  for (const one of [page, draft]) {
    await expect(one.getByText('Shared by Main and Draft.')).toBeVisible();
  }
  const wordings = (of: Page) => of.getByLabel('Wording', { exact: true });
  const look = (of: Page, name: string) => button(of, `Look of ${name}`);

  const row = page
    .locator('div')
    .filter({ has: page.locator(':scope > [aria-label="Look of uses"]') });
  await row.getByLabel('Wording', { exact: true }).fill('dùng 🙂');
  await page.keyboard.press('Enter');
  await waitUntilSaved(page);
  await comeBack(draft);
  await expect(look(draft, 'dùng 🙂')).toBeVisible();
  const count = await wordings(draft).count();
  await button(draft, 'Add kind').click();
  await waitUntilSaved(draft);
  await comeBack(page);
  await expect(wordings(page)).toHaveCount(count + 1);

  await button(page, 'Actions for dùng 🙂').click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(page.getByText('Deleted “dùng 🙂” in Main and Draft')).toBeVisible();
  await waitUntilSaved(page);
  const typeId = async () => (await readStored(inDraft, 'relationships', 'rel_draft')).typeId;
  await expect.poll(typeId).toBe('rlt_related');
  await button(page, 'Undo').click();
  await expect.poll(typeId).toBe('rlt_uses');
  await reload(draft);
  await expect(look(draft, 'dùng 🙂')).toBeVisible();
});

test('concepts that were copied in one workspace are not placed on a board of the other', async ({
  page,
  server: { inDraft },
}) => {
  await fillDraft(inDraft);
  await openBoard(page, 'redis-overview');
  await node(page, 'redis').click();
  await page.keyboard.press('Control+c');
  await openInDraft(page, 'money');
  await page.keyboard.press('Control+v');
  await expect(notice(page, 'These concepts are in the main workspace')).toBeVisible();
  await expect(page.locator('.react-flow__node')).toHaveCount(2);
});

test.describe('without a connection', () => {
  test.use({ allowErrors: /^Failed to load resource: net::ERR/ });

  test('“Clean up” changes nothing when it cannot see what is on a drawing', async ({
    page,
    server: { inDraft },
  }) => {
    await fillDraft(inDraft);
    await visit(page, '/draft/knowledge');
    await page.route('**/records/drawings/**', (route) => route.abort());
    await button(page, 'Clean up…').click();
    await expect(notice(page, 'Draft could not be cleaned up')).toContainText(
      'Nothing was changed',
    );
    await expect(cleaning(page)).toHaveCount(0);
    await expect(concepts(page)).toHaveCount(6);
  });

  test('nothing gets lost when he switches while something is being written, or without a connection', async ({
    page,
    context,
    server: { inDraft },
  }) => {
    await fillDraft(inDraft);
    await visit(page, '/draft/concepts/cpt_interest');
    await pageEditor(page).click();
    await page.keyboard.type('Ngay trước khi đi');
    await goTo(page, 'Main');
    await expect(page).toHaveURL('/main/knowledge');
    await goTo(page, 'Draft');
    await expect(page).toHaveURL('/draft/concepts/cpt_interest');
    await expect(pageEditor(page)).toHaveText('Ngay trước khi đi');

    await context.setOffline(true);
    await pageEditor(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(', và không có mạng');
    await goTo(page, 'Main');
    await expect(notice(page, 'Main could not be opened')).toContainText('It needs a connection');
    await context.setOffline(false);
    await expect(page).toHaveURL('/draft/concepts/cpt_interest');
    await reload(page);
    await expect(pageEditor(page)).toHaveText('Ngay trước khi đi, và không có mạng');
  });
});
