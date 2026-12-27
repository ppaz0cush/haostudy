import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { Locator, Page } from '@playwright/test';
import { pageEditor, panelEditor } from './editors';
import {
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
import type { TestServer } from './server.ts';

/** A real client that may write, as AIs use it. */
async function connectAi(server: TestServer, name: string) {
  const client = new Client({ name: 'test', version: '1' });
  const headers = { Authorization: `Bearer ${await server.createKey('write', name)}` };
  await client.connect(
    new StreamableHTTPClientTransport(new URL('/mcp', server.url), { requestInit: { headers } }),
  );
  return async <T = unknown>(tool: string, args: Record<string, unknown>): Promise<T> => {
    const { content, isError } = await client.callTool({ name: tool, arguments: args });
    const [answer] = content.map((part) => (part.type === 'text' ? part.text : ''));
    if (isError) throw new Error(answer);
    return JSON.parse(answer!) as T;
  };
}
type Ai = Awaited<ReturnType<typeof connectAi>>;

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

/** The app asks for changes when the user comes back to it. */
const comeBack = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));
const entry = (page: Page, title: string): Locator => page.getByRole('listitem', { name: title });
const press = (page: Page, button: string, title: string) =>
  page.getByRole('button', { name: `${button}: “${title}”` }).click();
const notice = (page: Page, text: string): Locator => page.getByRole('dialog', { name: text });

test('a graph goes and comes back while its board is open', async ({ page, context, server }) => {
  const job = 'Nối Redis với Kafka 🎯';
  const ai = await connectAi(server, 'ChatGPT');
  await openBoard(page, 'redis-overview');
  await ai('create_graph', {
    job,
    boardId: 'brd_redis-overview',
    concepts: [
      { key: 'k', title: 'Kafka Streams 🐘', markdown: 'Luồng dữ liệu\n\n```java\npoll();\n```' },
      { key: 'r', id: 'cpt_redis' },
    ],
    connections: [{ source: 'k', target: 'r', label: 'reads from' }],
  });
  await comeBack(page);
  await expect(nodeNamed(page, 'Kafka Streams 🐘')).toBeVisible();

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
  await expect(other.getByRole('link', { name: 'Kafka Streams 🐘' })).toHaveCount(0);
  await comeBack(page);
  await expect(nodeNamed(page, 'Kafka Streams 🐘')).toHaveCount(0);
  await expect(node(page, 'redis')).toBeVisible();

  await press(other, 'Bring back', job);
  await expect(other.getByRole('link', { name: 'Kafka Streams 🐘' }).first()).toBeVisible();
  await comeBack(page);
  await expect(nodeNamed(page, 'Kafka Streams 🐘')).toBeVisible();
  await reload(page);
  await expect(nodeNamed(page, 'Kafka Streams 🐘')).toBeVisible();
});

test('his own words stay in a text that an AI has changed as well, also those of this moment', async ({
  page,
  server,
}) => {
  const job = 'Explain rate limiting in Vietnamese';
  const ai = await connectAi(server, 'Claude');
  const id = 'cpt_rate-limiting';
  await rewrite(ai, job, id, 'A limit is a policy', 'Giới hạn là một chính sách.');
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
    await expect(editor).toContainText('A limit is a policy');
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
    ai('save_concepts', { job, concepts: [{ id: 'cpt_redis-functions', ...concept }] });
  const version = await versionOf(chatGpt, 'cpt_redis-functions');
  const vietnamese = { title: 'Hàm trong Redis', description: 'Chạy trên máy chủ' };
  await save(chatGpt, first, { version, ...vietnamese });
  await save(claude, second, { title: 'Hàm Redis' });

  await page.goto('/ai-activity');
  await press(page, 'Undo all', first);
  await expect(notice(page, `Partly undone: “${first}”`)).toBeVisible();
  const reason = entry(page, first).getByRole('link', { name: `“${second}” by Claude` });
  await expect(entry(page, first)).toContainText('has changed its title since');
  await reason.click();
  await press(page, 'Undo all', second);
  await expect(notice(page, `Undone: “${second}”`)).toBeVisible();
  await page.goBack();
  await press(page, 'Undo the rest', first);
  await expect(notice(page, `Undone: “${first}”`)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Undo/ })).toHaveCount(0);
  await page.goto('/concepts/cpt_redis-functions');
  await expect(page.getByLabel('Title')).toHaveValue('Redis Functions');
});

test('it does not claim to have undone what he has changed himself since', async ({
  page,
  server,
}) => {
  const job = 'Shorter names';
  const ai = await connectAi(server, 'Claude');
  await ai('save_concepts', { job, concepts: [{ id: 'cpt_redis-functions', title: 'Hàm' }] });
  await visit(page, '/concepts/cpt_redis-functions');
  await page.getByLabel('Title').fill('Hàm của tôi');
  await page.keyboard.press('Enter');
  await waitUntilSaved(page);
  await page.goto('/ai-activity');
  await press(page, 'Undo all', job);
  await expect(notice(page, `Nothing undone: “${job}”`)).toBeVisible();
  await expect(entry(page, job)).toContainText('Nothing was undone.');
  await expect(entry(page, job)).not.toContainText('too long ago');
  await expect(page.getByRole('button', { name: `Undo all: “${job}”` })).toBeVisible();
  await page.goto('/concepts/cpt_redis-functions');
  await expect(page.getByLabel('Title')).toHaveValue('Hàm của tôi');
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

test('what another AI undoes comes first and says who it was, and what he undoes stays undone', async ({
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
  await expect(grok('undo_ai_job', { job, bringBack: true })).rejects.toThrow('Only he can');
  await press(page, 'Bring back', first);
  await expect(latest).toContainText('Brought back just now');
});

test.describe('without a connection', () => {
  test.use({ allowErrors: /ERR_INTERNET_DISCONNECTED|ERR_FAILED|status of 503/ });

  test('nothing is touched, and what was typed is kept', async ({ page, context, server }) => {
    const job = 'Describe functions';
    const ai = await connectAi(server, 'ChatGPT');
    const id = 'cpt_redis-functions';
    const concepts = [{ id, version: await versionOf(ai, id), description: 'Của AI' }];
    await ai('save_concepts', { job, concepts });
    await visit(page, '/ai-activity?peek=concept:cpt_redis-functions');
    await expect(entry(page, job)).toBeVisible();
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
    await visit(page, '/ai-activity?peek=concept:cpt_redis-functions');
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
  await visit(page, '/knowledge');
  await sidebar(page).getByRole('link', { name: 'AI activity' }).click();
  await expect(page.getByText('No AI has changed anything yet')).toBeVisible();
  const ai = await connectAi(server, 'Claude');
  const version = await versionOf(ai, 'cpt_redis');
  const concepts = [{ id: 'cpt_redis', version, description: '' }];
  await ai('save_concepts', { job: 'Without a description', concepts });
  await ai('save_topic', { job: 'Something else', name: 'Kafka' });

  await page.goto('/knowledge');
  await expect(sidebar(page)).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Search' }).fill('ai activity');
  await page.getByRole('option', { name: 'Open AI activity' }).click();
  await expect(entry(page, 'Something else')).toBeVisible();

  await page.goto('/settings/ai');
  await page.getByRole('link', { name: /^What Claude.* has done$/ }).click();
  await expect(page.getByText('Only what Claude has done.')).toBeVisible();

  await page.goto('/concepts/cpt_redis');
  await page.getByRole('button', { name: 'Concept actions' }).click();
  await page.getByRole('menuitem', { name: 'Version history…' }).click();
  await page.getByRole('tab', { name: 'Details' }).click();
  await page
    .getByRole('dialog')
    .getByRole('link', { name: /Claude/ })
    .first()
    .click();
  await expect(entry(page, 'Without a description')).toBeVisible();
  await expect(entry(page, 'Something else')).toHaveCount(0);
});
