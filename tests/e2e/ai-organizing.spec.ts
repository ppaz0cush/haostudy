import type { Page } from '@playwright/test';
import { comeBack, connectAi, entry, notice, press, type Ai } from './ai';
import { addParagraph, pageEditor } from './editors';
import { expect, reload, test, visit, waitUntilSaved } from './fixtures';

const tab = (page: Page, name: string) =>
  page.getByRole('tablist', { name: 'Table views' }).getByRole('tab', { name });

/** In another tab, while the page itself stays open. */
async function undoElsewhere(page: Page, job: string): Promise<void> {
  const other = await page.context().newPage();
  await other.goto('/ai-activity');
  await press(other, 'Undo all', job);
  await expect(notice(other, `Undone: “${job}”`)).toBeVisible();
  await other.close();
  await comeBack(page);
}

test('a table view of an AI is there at once, shows what it found, and goes with "Undo all"', async ({
  page,
  server,
}) => {
  const job = 'Khung nhìn ôn tập';
  const name = 'Java, lâu rồi 🕰️';
  const ai = await connectAi(server, 'ChatGPT');
  await visit(page, '/folders/fol_interview');
  await expect(page.getByRole('tablist', { name: 'Table views' })).toBeVisible();
  await expect(tab(page, name)).toHaveCount(0);

  const filter = { topicIds: ['top_java'], type: ['question'] };
  const found = await ai<{ total: number; items: { title: string }[] }>('list_records', {
    kind: 'concepts',
    ...filter,
  });
  expect(found.total).toBeGreaterThan(1);
  await ai('save_table_view', { job, name, folderId: 'fol_interview', ...filter });
  await comeBack(page);
  await tab(page, name).click();
  await expect(page).toHaveURL(/view=tbv_/);
  const showsAllFound = async () => {
    for (const { title } of found.items) {
      await expect(page.getByRole('grid').getByRole('link', { name: title })).toBeVisible();
    }
    await expect(page.getByText(`${found.total} concepts`)).toBeVisible();
  };
  await showsAllFound();
  await reload(page);
  await showsAllFound();

  await undoElsewhere(page, job);
  await expect(tab(page, name)).toHaveCount(0);
  await expect(page.getByRole('grid').getByRole('row').nth(3)).toBeVisible();
});

/** Deletes a concept as the user does. Returns what it was connected with. */
async function deleteKey(page: Page): Promise<string[]> {
  await page.goto('/concepts/cpt_idempotency-key');
  const related = page.getByRole('main').getByRole('region');
  // What the server has to look for comes last.
  await expect(related.filter({ hasText: 'Appears in' })).toBeVisible();
  const before = await related.allInnerTexts();
  await page.getByRole('button', { name: 'Concept actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await waitUntilSaved(page);
  return before;
}

test('an AI restores something while the trash is open, and "Undo all" puts it back there', async ({
  page,
  server,
}) => {
  const job = 'Khôi phục Idempotency key';
  const ai = await connectAi(server, 'Grok');
  const before = await deleteKey(page);
  await page.goto('/trash');
  await expect(entry(page, 'Idempotency key')).toBeVisible();

  const { entries } = await ai<{ entries: { entry: string }[] }>('list_trash', {});
  await ai('restore', { job, entry: entries[0]!.entry });
  await comeBack(page);
  await expect(page.getByText('The trash is empty')).toBeVisible();
  await page.goto('/concepts/cpt_idempotency-key');
  await expect(pageEditor(page)).toContainText('The client makes an id');
  await expect
    .poll(() => page.getByRole('main').getByRole('region').allInnerTexts())
    .toEqual(before);

  await page.goto('/trash');
  await expect(page.getByText('The trash is empty')).toBeVisible();
  await undoElsewhere(page, job);
  await expect(entry(page, 'Idempotency key')).toContainText(/\d+ lines?/);
  await entry(page, 'Idempotency key').getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText('The trash is empty')).toBeVisible();
  await page.goto('/concepts/cpt_idempotency-key');
  await expect(pageEditor(page)).toContainText('The client makes an id');
  await expect
    .poll(() => page.getByRole('main').getByRole('region').allInnerTexts())
    .toEqual(before);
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
  const id = 'cpt_rate-limiter';
  const typed = 'Tôi vừa viết câu này 🙂';
  const ai = await connectAi(server, 'Gemini');
  await page.goto(`/concepts/${id}`);
  await addParagraph(page, pageEditor(page), typed);
  await page.getByRole('textbox', { name: 'Name' }).fill('Giới hạn tốc độ');
  await page.keyboard.press('Enter');
  await waitUntilSaved(page);

  await restoreEarlier(ai, job, id);
  await comeBack(page);
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveText('Rate limiter');
  await expect(pageEditor(page)).toContainText('Allows each user');
  await expect(pageEditor(page)).not.toContainText(typed);
  await reload(page);
  await expect(pageEditor(page)).not.toContainText(typed);

  await undoElsewhere(page, job);
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveText('Giới hạn tốc độ');
  await expect(pageEditor(page)).toContainText(typed);
});
