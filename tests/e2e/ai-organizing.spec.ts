import type { Page } from '@playwright/test';
import { comeBack, connectAi, entry, notice, press, type Ai } from './ai';
import { drawBox, finish, insertDrawing, open, openEditor, picture, waitForCanvas } from './canvas';
import { addParagraph, pageEditor } from './editors';
import { expect, node, openBoard, reload, test, visit, waitUntilSaved } from './fixtures';
import { changeRows } from './stored';

const tab = (page: Page, name: string) =>
  page.getByRole('tablist', { name: 'Views' }).getByRole('tab', { name });

/** In another tab, while the page itself stays open. */
async function undoElsewhere(page: Page, job: string): Promise<void> {
  const other = await page.context().newPage();
  await other.goto('/ai-activity');
  await press(other, 'Undo all', job);
  await expect(notice(other, `Undone: “${job}”`)).toBeVisible();
  await other.close();
  await comeBack(page);
}

test('a view of an AI is there at once, shows what it found, and goes with "Undo all"', async ({
  page,
  server,
}) => {
  const job = 'Khung nhìn ôn tập';
  const name = 'Redis, lâu rồi 🕰️';
  const ai = await connectAi(server, 'ChatGPT');
  await visit(page, '/questions');
  await expect(tab(page, name)).toHaveCount(0);

  const filter = { topicIds: ['top_redis'], notReviewedForDays: 30 };
  const found = await ai<{ total: number }>('list_records', { kind: 'questions', ...filter });
  expect(found.total).toBeGreaterThan(0);
  const { id, url } = await ai<{ id: string; url: string }>('save_view', {
    job,
    name,
    of: 'questions',
    ...filter,
    groupBy: 'confidence',
  });
  await comeBack(page);
  await tab(page, name).click();
  await expect(page).toHaveURL(url);
  const showsAllFound = () =>
    expect(page.getByText(`${found.total} questions`, { exact: true })).toBeVisible();
  await showsAllFound();
  await reload(page);
  await showsAllFound();

  // What he sees belongs to him. "Reset" shows what was saved.
  await ai('save_view', { job, id, name: 'Tên mới', notReviewedForDays: 0, text: 'không có gì' });
  await comeBack(page);
  await expect(tab(page, 'Tên mới')).toHaveAttribute('aria-selected', 'true');
  await showsAllFound();
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByText('0 questions', { exact: true })).toBeVisible();

  await undoElsewhere(page, job);
  await expect(tab(page, 'Tên mới')).toHaveCount(0);
  await expect(tab(page, 'All')).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByRole('grid').getByRole('row').nth(3)).toBeVisible();
});

test('a template of an AI starts a new text, which stays when the template is undone', async ({
  page,
  server,
}) => {
  const job = 'Mẫu cho sự cố';
  const ai = await connectAi(server, 'Claude');
  const start = page
    .getByRole('group', { name: 'Start with a template' })
    .getByRole('button', { name: 'Sự cố 🔥' });
  await page.goto('/concepts/cpt_redis-functions');
  await pageEditor(page).click();
  const { id } = await ai<{ id: string }>('save_template', {
    job,
    name: 'Sự cố 🔥',
    order: 0,
    markdown: '## Chuyện gì đã xảy ra\n\n```bash\nkubectl logs\n```\n\n## Vì sao',
  });
  await ai('edit_text', {
    job,
    id,
    changes: [{ action: 'add_at_end', markdown: '## Lần sau' }],
  });
  await comeBack(page);
  await start.click();
  const headings = ['Chuyện gì đã xảy ra', 'Vì sao', 'Lần sau'];
  await expect(pageEditor(page).getByRole('heading')).toHaveText(headings);
  await waitUntilSaved(page);

  await undoElsewhere(page, job);
  await page.goto('/settings/templates');
  await expect(page.getByRole('region', { name: 'Templates' })).toContainText('Design problem');
  await expect(page.getByRole('region', { name: 'Templates' })).not.toContainText('Sự cố');
  await page.goto('/concepts/cpt_redis-functions');
  await expect(pageEditor(page).getByRole('heading')).toHaveText(headings);
  await expect(pageEditor(page)).toContainText('kubectl logs');
});

/** Deletes a concept as the user does. Returns what it was connected with. */
async function deleteRedisCluster(page: Page): Promise<string[]> {
  await page.goto('/concepts/cpt_redis-cluster');
  const related = page.getByRole('main').getByRole('region');
  await expect(related.first()).toBeVisible();
  const before = await related.allInnerTexts();
  await page.getByRole('button', { name: 'Concept actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete everywhere' }).click();
  await waitUntilSaved(page);
  return before;
}

test('an AI restores something while the trash is open, and "Undo all" puts it back there', async ({
  page,
  server,
}) => {
  const job = 'Khôi phục Redis Cluster';
  const ai = await connectAi(server, 'Grok');
  const before = await deleteRedisCluster(page);
  await page.goto('/trash');
  await expect(entry(page, 'Redis Cluster')).toBeVisible();

  const { entries } = await ai<{ entries: { entry: string }[] }>('list_trash', {});
  await ai('restore', { job, entry: entries[0]!.entry });
  await comeBack(page);
  await expect(page.getByText('The trash is empty')).toBeVisible();
  await page.goto('/concepts/cpt_redis-cluster');
  await expect(pageEditor(page)).toContainText('hash slot');
  expect(await page.getByRole('main').getByRole('region').allInnerTexts()).toEqual(before);
  await openBoard(page, 'redis-overview');
  await expect(node(page, 'redis-cluster')).toBeVisible();

  await page.goto('/trash');
  await expect(page.getByText('The trash is empty')).toBeVisible();
  await undoElsewhere(page, job);
  await expect(entry(page, 'Redis Cluster')).toContainText('with its text');
  await entry(page, 'Redis Cluster').getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText('The trash is empty')).toBeVisible();
  await page.goto('/concepts/cpt_redis-cluster');
  await expect(pageEditor(page)).toContainText('hash slot');
  expect(await page.getByRole('main').getByRole('region').allInnerTexts()).toEqual(before);
});

/** What get_history says about a concept. */
interface History {
  version: string;
  versions: { current: { version: string }; earlier: { revision: number }[] };
  changes: { revision: number; before: object }[];
}

/** The text before the latest change of it, and the title before the latest change of that. */
async function restoreEarlier(ai: Ai, job: string, id: string): Promise<void> {
  const { current, earlier } = (await ai<History>('get_history', { id })).versions;
  await ai('restore', { job, id, revision: earlier[0]!.revision, version: current.version });
  // The concept has another version by that, too.
  const { version, changes } = await ai<History>('get_history', { id });
  const { revision } = changes.find(({ before }) => 'title' in before)!;
  await ai('restore', { job, id, revision, version, fields: ['title'] });
}

test('an earlier text and title come back into the open concept, and what he has typed is a version', async ({
  page,
  server,
}) => {
  const job = 'Như tuần trước';
  const id = 'cpt_rate-limiting';
  const typed = 'Tôi vừa viết câu này 🙂';
  const ai = await connectAi(server, 'Gemini');
  await page.goto(`/concepts/${id}`);
  await addParagraph(page, pageEditor(page), typed);
  await page.getByLabel('Title').fill('Giới hạn tốc độ');
  await page.keyboard.press('Enter');
  await waitUntilSaved(page);

  await restoreEarlier(ai, job, id);
  await comeBack(page);
  await expect(page.getByLabel('Title')).toHaveValue('Rate Limiting');
  await expect(pageEditor(page)).toContainText('A limit is a policy');
  await expect(pageEditor(page)).not.toContainText(typed);
  await reload(page);
  await expect(pageEditor(page)).not.toContainText(typed);

  await undoElsewhere(page, job);
  await expect(page.getByLabel('Title')).toHaveValue('Giới hạn tốc độ');
  await expect(pageEditor(page)).toContainText(typed);
});

test.describe('drawings', () => {
  // Chrome reports an event listener inside of Excalidraw that it does not allow. It is harmless.
  test.use({ allowErrors: /unload is not allowed/ });

  test('an earlier drawing comes back into the open text with its own picture', async ({
    page,
    server,
  }) => {
    const job = 'Bản vẽ cũ';
    const [before, after] = ['Cũ 🐢', 'Cũ 🐢, Mới 🐇'];
    const ai = await connectAi(server, 'ChatGPT');
    await openEditor(page);
    await insertDrawing(page);
    await drawBox(page, 500, before);
    await finish(page);
    await waitUntilSaved(page);
    const small = (await picture(page).getAttribute('src'))!;
    // Within ten minutes, it would be the same version.
    await changeRows(server, "UPDATE drawings SET created_at = '2026-01-01T00:00:00.000Z'");
    await open(page, before).click();
    await waitForCanvas(page);
    await drawBox(page, 900, 'Mới 🐇');
    await finish(page);
    await waitUntilSaved(page);
    await expect(picture(page)).not.toHaveAttribute('src', small);

    const { parts } = await ai<{ parts: { markdown: string }[] }>('read_text', {
      id: 'cpt_redis-functions',
      format: 'parts',
    });
    const [id] = /drw_[\w-]+/.exec(JSON.stringify(parts))!;
    const { current, earlier } = (await ai<History>('get_history', { id })).versions;
    const { version } = current;
    await ai('restore', { job, id, revision: earlier[0]!.revision, version });
    await comeBack(page);
    await expect(open(page, after)).toHaveCount(0);
    await expect(open(page, before)).toBeVisible();
    await expect(picture(page)).toHaveAttribute('src', small);
    await reload(page);
    await expect(picture(page)).toHaveAttribute('src', small);

    await undoElsewhere(page, job);
    await expect(open(page, after)).toBeVisible();
    await expect(picture(page)).not.toHaveAttribute('src', small);
  });
});
