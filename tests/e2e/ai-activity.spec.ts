import type { Locator } from '@playwright/test';
import { comeBack, connectAi, entry, notice, press, type Ai } from './ai';
import { pageEditor, panelEditor } from './editors';
import { expect, reload, sidebar, test, visit, waitUntilSaved } from './fixtures';

interface Part {
  id: string;
  markdown: string;
}
/** Replaces the paragraph that begins like this. */
async function rewrite(ai: Ai, job: string, id: string, beginning: string, markdown: string) {
  const text = await ai<{ version: string; parts: Part[] }>('read_text', { id, format: 'parts' });
  const { id: blockId } = text.parts.find((part) => part.markdown.startsWith(beginning))!;
  const changes = [{ action: 'replace', blockId, markdown }];
  await ai('edit_text', { job, id, version: text.version, changes });
}
/** Has to be read before a description is replaced. */
const versionOf = async (ai: Ai, id: string) =>
  (await ai<{ metadata: { version: string } }>('fetch', { id })).metadata.version;

test('what an AI has created goes and comes back in every open tab', async ({
  page,
  context,
  server,
}) => {
  const job = 'Ghi lại Kafka Streams 🎯';
  const title = 'Kafka Streams 🐘';
  const ai = await connectAi(server, 'ChatGPT');
  await visit(page, '/folders/fol_everything');
  await page.getByLabel('Filter by name').fill('kafka streams');
  const row = page.getByRole('grid').getByRole('link', { name: title });
  await expect(row).toHaveCount(0);
  await ai('save_concepts', {
    job,
    concepts: [{ title, markdown: 'Luồng dữ liệu\n\n```java\npoll();\n```' }],
  });
  await comeBack(page);
  await expect(row).toBeVisible();

  const other = await context.newPage();
  await other.goto('/ai-activity');
  await expect(entry(other, job)).toContainText('ChatGPT');
  await expect(entry(other, job)).toContainText('Added 1 concept');
  await other.getByRole('button', { name: `Show details of “${job}”` }).click();
  const details = other.getByRole('list', { name: 'What was done' });
  await details.getByRole('button', { name: /^Show text/ }).click();
  await expect(details).toContainText('Luồng dữ liệu');

  await press(other, 'Undo all', job);
  await expect(notice(other, `Undone: “${job}”`)).toBeVisible();
  await expect(other.getByRole('link', { name: title })).toHaveCount(0);
  await comeBack(page);
  await expect(row).toHaveCount(0);

  await press(other, 'Bring back', job);
  await expect(other.getByRole('link', { name: title }).first()).toBeVisible();
  await comeBack(page);
  await expect(row).toBeVisible();
  await reload(page);
  await page.getByLabel('Filter by name').fill('kafka streams');
  await expect(row).toBeVisible();
});

test('his own words stay in a text that an AI has changed as well, also those of this moment', async ({
  page,
  server,
}) => {
  const job = 'Explain rate limiting in Vietnamese';
  const ai = await connectAi(server, 'Claude');
  const id = 'cpt_rate-limiter';
  await rewrite(ai, job, id, 'Allows each user', 'Giới hạn là một chính sách.');
  const changes = [
    { action: 'add_at_end', markdown: 'Ví dụ: `429 Too Many Requests`' },
    { action: 'add_at_end', markdown: 'Của AI 🤖' },
  ];
  await ai('edit_text', { job, id, changes });

  await visit(page, `/ai-activity?peek=concept:${id}`);
  const text = panelEditor(page);
  await text.getByText('Ví dụ: 429').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' — tôi thích cách này 🙂');
  await press(page, 'Undo all', job);

  await expect(entry(page, job)).toContainText('Partly undone');
  const stays = page.getByRole('list', { name: 'What was not undone' });
  await expect(stays).toContainText('was changed since');
  await expect(stays).toContainText('429 Too Many Requests');
  const expectBoth = async (editor: Locator) => {
    await expect(editor).toContainText('Allows each user');
    await expect(editor).toContainText('429 Too Many Requests — tôi thích cách này 🙂');
    await expect(editor).not.toContainText('Giới hạn là một chính sách.');
    await expect(editor).not.toContainText('Của AI 🤖');
  };
  await expectBoth(text);
  await page.goto(`/concepts/${id}`);
  await expectBoth(pageEditor(page));

  await page.goto('/ai-activity');
  await press(page, 'Bring back', job);
  await expect(entry(page, job)).not.toContainText('undone');
  await page.goto(`/concepts/${id}`);
  await expect(pageEditor(page)).toContainText('Giới hạn là một chính sách.');
  await expect(pageEditor(page)).toContainText('429 Too Many Requests — tôi thích cách này 🙂');
});

test('what an AI has written asks no other website when it is opened', async ({ page, server }) => {
  const job = 'Ghi chú có hình 🖼️';
  const ai = await connectAi(server, 'Gemini');
  const outside = (file: string) => `https://tracker.example/${file}?notes=mật-khẩu`;
  const asked: string[] = [];
  await page.route(/tracker\.example/, (route) => {
    asked.push(route.request().url());
    return route.abort();
  });
  const { concepts } = await ai<{ concepts: { id: string }[] }>('save_concepts', {
    job,
    concepts: [{ title: 'Hình', markdown: `Trước\n\n![Sơ đồ](${outside('a.png')})\n\nSau` }],
  });
  const { id } = concepts[0]!;
  const blocks = ['image', 'video', 'audio', 'file'].map((type) => ({
    type,
    props: { url: outside(type), caption: `Một ${type}` },
  }));
  const changes = [{ action: 'add_at_end', blocks: JSON.stringify(blocks) }];
  await ai('edit_text', { job, id, changes });

  await page.goto(`/concepts/${id}`);
  const text = pageEditor(page);
  await expect(text.getByRole('link', { name: 'Sơ đồ' })).toHaveAttribute('href', /a\.png\?notes=/);
  await expect(text.getByRole('link', { name: 'Một video' })).toBeVisible();
  await page.goto('/ai-activity');
  await page.getByRole('button', { name: `Show details of “${job}”` }).click();
  const details = page.getByRole('list', { name: 'What was done' });
  await details.getByRole('button', { name: /^Show text/ }).click();
  await expect(details).toContainText('Một audio');
  await page.waitForLoadState('networkidle');
  expect(asked).toEqual([]);
});

test('what another AI has changed later is undone first, and then the rest', async ({
  page,
  server,
}) => {
  const [first, second] = ['Rename to Vietnamese', 'Shorter names'];
  const chatGpt = await connectAi(server, 'ChatGPT');
  const claude = await connectAi(server, 'Claude');
  const save = (ai: Ai, job: string, concept: object) =>
    ai('save_concepts', { job, concepts: [{ id: 'cpt_raft', ...concept }] });
  const version = await versionOf(chatGpt, 'cpt_raft');
  await save(chatGpt, first, { version, title: 'Đồng thuận trong cụm', priority: 'high' });
  await save(claude, second, { title: 'Đồng thuận' });

  await page.goto('/ai-activity');
  await press(page, 'Undo all', first);
  await expect(notice(page, `Partly undone: “${first}”`)).toBeVisible();
  const reason = entry(page, first).getByRole('link', { name: `“${second}” by Claude` });
  await expect(entry(page, first)).toContainText(/has changed its (title|name) since/);
  await reason.click();
  await press(page, 'Undo all', second);
  await expect(notice(page, `Undone: “${second}”`)).toBeVisible();
  await page.goBack();
  await press(page, 'Undo the rest', first);
  await expect(notice(page, `Undone: “${first}”`)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Undo/ })).toHaveCount(0);
  await page.goto('/concepts/cpt_raft');
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveText('Raft');
});

test('it does not claim to have undone what he has changed himself since', async ({
  page,
  server,
}) => {
  const job = 'Shorter names';
  const ai = await connectAi(server, 'Claude');
  await ai('save_concepts', { job, concepts: [{ id: 'cpt_raft', title: 'Hàm' }] });
  await visit(page, '/concepts/cpt_raft');
  await page.getByRole('textbox', { name: 'Name' }).fill('Hàm của tôi');
  await page.keyboard.press('Enter');
  await waitUntilSaved(page);
  await page.goto('/ai-activity');
  await press(page, 'Undo all', job);
  await expect(notice(page, `Nothing undone: “${job}”`)).toBeVisible();
  await expect(entry(page, job)).toContainText('Nothing was undone.');
  await expect(entry(page, job)).not.toContainText('too long ago');
  await expect(page.getByRole('button', { name: `Undo all: “${job}”` })).toBeVisible();
  await page.goto('/concepts/cpt_raft');
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveText('Hàm của tôi');
});

test('it says when somebody else was first, and the name stays when the AI is gone', async ({
  page,
  context,
  server,
}) => {
  const ai = await connectAi(server, 'Grok 🚀');
  await ai('save_topic', { job: 'A topic for queues', name: 'Hàng đợi' });
  await visit(page, '/ai-activity');
  const other = await context.newPage();
  await visit(other, '/ai-activity');
  await press(other, 'Undo all', 'A topic for queues');
  await expect(notice(other, 'Undone:')).toBeVisible();
  await server.db.prepare(`DELETE FROM sessions WHERE kind = 'key'`).run();

  await press(page, 'Undo all', 'A topic for queues');
  await expect(notice(page, 'There was nothing left to undo')).toBeVisible();
  for (const tab of [page, other]) {
    await expect(entry(tab, 'A topic for queues')).toContainText('Grok 🚀');
    await expect(entry(tab, 'A topic for queues')).toContainText('Undone');
  }
});

test('what another AI undoes or brings back comes first and says who it was, also after he has undone it himself', async ({
  page,
  server,
}) => {
  const [first, second] = ['A topic for queues', 'A topic for caches'];
  const claude = await connectAi(server, 'Claude');
  const grok = await connectAi(server, 'Grok 🚀');
  const { job } = await claude<{ job: string }>('save_topic', { job: first, name: 'Hàng đợi' });
  await claude('save_topic', { job: second, name: 'Bộ nhớ đệm' });
  await grok('undo_ai_job', { job });
  await visit(page, '/ai-activity');
  const latest = page.getByRole('list', { name: 'AI activity' }).getByRole('listitem').first();
  await expect(latest).toHaveAccessibleName(first);
  await expect(latest).toContainText('Undone by Grok 🚀');
  await grok('undo_ai_job', { job, bringBack: true });
  await comeBack(page);
  await expect(latest).toContainText('Brought back by Grok 🚀');

  await press(page, 'Undo all', first);
  await expect(latest).toContainText('Undone just now');
  await grok('undo_ai_job', { job, bringBack: true });
  await comeBack(page);
  await expect(latest).toContainText('Brought back by Grok 🚀');
  await press(page, 'Undo all', first);
  await expect(latest).toContainText('Undone just now');
  await press(page, 'Bring back', first);
  await expect(latest).toContainText('Brought back just now');
});

test.describe('without a connection', () => {
  test.use({ allowErrors: /ERR_INTERNET_DISCONNECTED|ERR_FAILED|status of 503/ });

  test('nothing is touched, and what was typed is kept', async ({ page, context, server }) => {
    const job = 'Describe functions';
    const ai = await connectAi(server, 'ChatGPT');
    const id = 'cpt_raft';
    const concepts = [{ id, version: await versionOf(ai, id), priority: 'high' }];
    await ai('save_concepts', { job, concepts });
    await visit(page, '/ai-activity?peek=concept:cpt_raft');
    await expect(entry(page, job)).toBeVisible();
    // Parts of the page beside it may still be on their way, and would be missing then.
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await panelEditor(page).click();
    await page.keyboard.type('Gõ khi mất mạng 📴 ');
    await press(page, 'Undo all', job);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('This could not be undone');
    await expect(dialog).toContainText('is saved yet, so nothing was touched');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: `Undo all: “${job}”` })).toBeFocused();

    await context.setOffline(false);
    await visit(page, '/ai-activity?peek=concept:cpt_raft');
    await expect(panelEditor(page)).toContainText('Gõ khi mất mạng 📴');
    await waitUntilSaved(page);
    await press(page, 'Undo all', job);
    await expect(notice(page, `Undone: “${job}”`)).toBeVisible();
    await expect(panelEditor(page)).toContainText('Gõ khi mất mạng 📴');
  });

  test('a large job that was interrupted goes on where it stopped', async ({ page, server }) => {
    const job = 'Add a summary everywhere';
    const ai = await connectAi(server, 'ChatGPT');
    const { items } = await ai<{ items: { id: string }[] }>('list_records', {
      kind: 'concepts',
      limit: 12,
    });
    const changes = [{ action: 'add_at_end', markdown: 'Tóm tắt của AI' }];
    for (const { id } of items) await ai('edit_text', { job, id, changes });
    await page.goto('/ai-activity');
    let requests = 0;
    await page.route('**/undo', (route) => (++requests === 2 ? route.abort() : route.continue()));
    await press(page, 'Undo all', job);
    await expect(page.getByRole('dialog')).toContainText('Only a part is undone');
    await page.keyboard.press('Enter');
    await expect(entry(page, job)).toContainText('because it was interrupted');
    await press(page, 'Undo the rest', job);
    await expect(notice(page, `Undone: “${job}”`)).toBeVisible();
    expect(requests).toBeGreaterThan(2);
    await page.goto(`/concepts/${items.at(-1)!.id}`);
    await expect(pageEditor(page)).toBeVisible();
    await expect(pageEditor(page)).not.toContainText('Tóm tắt của AI');
  });
});

test('there is a way to it from everywhere, and it says what will be there', async ({
  page,
  server,
}) => {
  await visit(page, '/folders/fol_everything');
  await sidebar(page).getByRole('link', { name: 'AI activity' }).click();
  await expect(page.getByText('No AI has changed anything yet')).toBeVisible();
  const ai = await connectAi(server, 'Claude');
  const version = await versionOf(ai, 'cpt_cache');
  const concepts = [{ id: 'cpt_cache', version, priority: 'low' }];
  await ai('save_concepts', { job: 'Less important', concepts });
  await ai('save_topic', { job: 'Something else', name: 'Kafka' });

  await page.goto('/folders/fol_everything');
  await expect(sidebar(page)).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Search' }).fill('ai activity');
  await page.getByRole('option', { name: 'Open AI activity' }).click();
  await expect(entry(page, 'Something else')).toBeVisible();

  await page.goto('/settings/ai');
  await page.getByRole('link', { name: /^What Claude.* has done$/ }).click();
  await expect(page.getByText('Only what Claude has done.')).toBeVisible();

  await page.goto('/concepts/cpt_cache');
  await page.getByRole('button', { name: 'Concept actions' }).click();
  await page.getByRole('menuitem', { name: 'Version history…' }).click();
  await page.getByRole('tab', { name: 'Details' }).click();
  await page
    .getByRole('dialog')
    .getByRole('link', { name: /Claude/ })
    .first()
    .click();
  await expect(entry(page, 'Less important')).toBeVisible();
  await expect(entry(page, 'Something else')).toHaveCount(0);
});
