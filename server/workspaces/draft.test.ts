import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { FoundPage } from '@/contract';
import { BASES } from '@/domain';
import { TOOLS } from '../ai/tools';
import { LIST_KINDS } from '../ai/lists';
import { signedInClient } from '../testing/client';
import { startWriter } from '../testing/ai-writer';
import { ONE_OF_EACH, storeOneOfEach } from '../testing/one-of-each';
import { readApi } from '../testing/openapi';
import { startProgram, type Program } from '../testing/program';
import { concept, question, text } from '../testing/records';

type Draft = Awaited<ReturnType<Program['startDraft']>>;

let program: Program;
let draft: Draft;
beforeEach(async () => {
  program = await startProgram();
  draft = await program.startDraft();
});

const search = async ({ ask }: Pick<Program, 'ask'>, query: string) => {
  // Each request prepares some of the texts.
  for (;;) {
    const page = await ask<FoundPage>('GET', `/search?query=${query}&partial=no`);
    if (!page.isIncomplete) return page.items.map(({ title }) => title);
  }
};

describe('nothing in one workspace is found in the other', () => {
  /** What only the main one has: something of every record, and of what was deleted and changed there. */
  const WORDS =
    'Cache-aside, Reads the cache first, Caching, Reading fast, In memory, Basics, When to use a cache?, Think of writes, Đọc trước, Máy chủ, sơ đồ, Để ôn, Gone for now, Only this job'.split(
      ', ',
    );
  const IDS = [...Object.values(ONE_OF_EACH).map(({ id }) => id), 'cpt_gone'];
  const wordsIn = (answers: readonly string[]) =>
    WORDS.filter((word) => answers.some((answer) => answer.includes(word)));

  beforeEach(async () => {
    await storeOneOfEach(program);
    await program.store([concept('cpt_gone', { title: 'Gone for now' })]);
    await program.ask('DELETE', '/concepts/cpt_gone', undefined, {
      'X-HaoStudy-Job': 'Only this job',
    });
  });

  it('by any route', async () => {
    const { all } = await readApi();
    // The app names the workspace itself there, and what is about access and settings is the same for both.
    const isAboutOne = (route: string) =>
      !/^GET \/(workspaces?|account|backup|settings)\b/.test(route);
    const routes = all.map(({ route }) => route).filter((route) => route.startsWith('GET '));
    const addresses = routes.filter(isAboutOne).flatMap((route) => {
      const path = `${route.slice(4)}?query=cache&of=cpt_1&q=cache`;
      return path.includes('{') ? IDS.map((id) => path.replaceAll(/\{\w+\}/g, id)) : [path];
    });
    // Some of these questions are not known to a route, and it says so.
    const answersOf = async ({ send }: Pick<Program, 'send'>) => {
      const answers: string[] = [];
      for (const address of addresses) {
        for (const path of [
          address,
          address.split('?')[0]!,
          address.replace(/\?.*/, '?of=cpt_1'),
        ]) {
          answers.push(await (await send('GET', path)).text());
        }
      }
      return answers;
    };
    // Otherwise this test would look in the wrong places.
    expect(wordsIn(await answersOf(program))).toEqual(WORDS);
    expect(wordsIn(await answersOf(draft))).toEqual([]);
  });

  it('by any tool of an AI', async () => {
    const ai = await startWriter();
    const { id: job } = (
      await ai.use<{ items: { id: string }[] }>('list_ai_activity', { job: undefined })
    ).items[0]!;
    const inputs: Record<string, object[]> = {
      search: [{ query: 'cache' }, { query: 'gone' }],
      fetch: IDS.map((id) => ({ id })),
      list_records: [
        ...LIST_KINDS.map((kind) => ({ kind })),
        ...LIST_KINDS.map((kind) => ({ kind, of: 'cpt_1' })),
        ...LIST_KINDS.map((kind) => ({ kind, boardId: 'brd_1' })),
      ],
      get_graph: [{ of: 'cpt_1' }],
      read_text: IDS.map((id) => ({ id })),
      get_file: [{ id: 'att_1' }],
      get_history: IDS.map((id) => ({ id })),
      preview_deletion: [{ boardIds: ['brd_1'] }],
      list_ai_activity: [{}, { job }],
    };
    const reading = TOOLS.filter(
      ({ effect, isOnlyForMain }) => effect === 'reads' && !isOnlyForMain,
    );
    const answersOf = async (workspace?: string) => {
      const answers: string[] = [];
      for (const { name } of reading) {
        for (const input of inputs[name] ?? [{}]) {
          answers.push(JSON.stringify(await ai.use(name, { job: undefined, ...input, workspace })));
        }
      }
      return answers;
    };
    expect(wordsIn(await answersOf())).toEqual(WORDS);
    expect(wordsIn(await answersOf('draft'))).toEqual([]);
  });
});

it('the search keeps the prepared texts of both, whichever is asked', async () => {
  await program.create('/concepts', { title: 'Kafka 🎯', description: 'only here' });
  expect(await search(program, 'only')).toEqual(['Kafka 🎯']);
  // Draft begins with nothing, and still leaves alone what is there.
  expect(await search(draft, 'only')).toEqual([]);
  await draft.create('/concepts', { title: 'Lãi kép', description: 'only in Draft' });
  // If somebody prepared them again, this would be gone.
  await env.DB.prepare("UPDATE search_texts SET title = title || ' (kept)'").run();
  const titles = () =>
    env.DB.prepare('SELECT title FROM search_texts ORDER BY title')
      .all<{ title: string }>()
      .then(({ results }) => results.map(({ title }) => title));
  for (let round = 0; round < 2; round++) {
    expect(await search(draft, 'only')).toEqual(['Lãi kép']);
    expect(await search(program, 'only')).toEqual(['Kafka 🎯']);
  }
  expect(await titles()).toEqual(['kafka 🎯 (kept)', 'lai kep']);
});

describe('a request about one workspace', () => {
  const statuses = () =>
    env.DB.prepare('SELECT id, status FROM workspaces ORDER BY status')
      .all<{ id: string; status: string }>()
      .then(({ results }) => results.map(({ id, status }) => [id, status]));

  it('cannot save, replace or delete the other one, whatever id it names', async () => {
    const main = await signedInClient();
    // The same browser, on a page of Draft.
    const inDraft = await signedInClient({ base: BASES.draft.api });
    const before = await statuses();
    expect(before).toEqual([
      [program.workspaceId, 'current'],
      [draft.workspaceId, 'draft-current'],
    ]);
    const change = concept('cpt_new');
    const pairs = [
      [main, draft],
      [inDraft, program],
    ] as const;
    for (const [client, other] of pairs) {
      const path = `/workspaces/${other.workspaceId}`;
      const since = await other.ask('GET', '/workspace');
      const batch = { since, batch: crypto.randomUUID(), changes: [change] };
      const tried: [string, string, object?][] = [
        ['POST', `${path}/changes`, batch],
        ['POST', `${path}/activate`, { counts: {} }],
        ['POST', `${path}/import`, { table: 'topics', part: 'records', records: [] }],
        ['POST', `${path}/trash/purge`, { until: 1, keep: [] }],
        ['DELETE', path],
      ];
      for (const [method, at, body] of tried) {
        const { status } = await client.send(method, at, body);
        expect([404, 409], `${method} ${at}`).toContain(status);
      }
    }
    expect(await statuses()).toEqual(before);
    expect((await program.ask('GET', '/concepts/cpt_new')).error?.code).toBe('not_found');
  });

  it('puts aside and brings back only its own data', async () => {
    const inDraft = await signedInClient({ base: BASES.draft.api });
    await draft.create('/concepts', { title: 'Ý tưởng' });
    const { id } = await inDraft.ask<{ id: string }>('POST', '/workspaces', {});
    await inDraft.ask('POST', `/workspaces/${id}/activate`, { counts: {} });
    expect(await statuses()).toEqual([
      [program.workspaceId, 'current'],
      [id, 'draft-current'],
      [draft.workspaceId, 'draft-kept'],
    ]);
    const kept = async (client: Pick<Program, 'ask'>) =>
      (await client.ask<{ kept: { id: string }[] }>('GET', '/workspace')).kept.map((one) => one.id);
    expect(await kept(program)).toEqual([]);
    expect(await kept(draft)).toEqual([draft.workspaceId]);
    await inDraft.ask('POST', `/workspaces/${draft.workspaceId}/activate`, { counts: {} });
    expect(await draft.ask('GET', '/concepts')).toMatchObject({ items: [{ title: 'Ý tưởng' }] });
  });

  it('is not taken for the same request about the other one', async () => {
    const send = ({ ask }: Pick<Program, 'ask'>) =>
      ask('POST', '/concepts', { title: 'Same' }, { 'Idempotency-Key': 'the-same-key' });
    const first = await send(draft);
    expect(await send(draft)).toEqual(first);
    // The key belongs to a request about Draft, so this has to be a mistake.
    expect((await send(program)).error?.message).toContain('already used for another request');

    const ai = await startWriter();
    const concepts = [{ title: 'By an AI' }];
    await ai.use('save_concepts', { concepts });
    const { repeated } = await ai.use('save_concepts', { concepts, workspace: 'draft' });
    expect(repeated).toBeUndefined();
    expect(await search(program, 'by an ai')).toEqual(['By an AI']);
    expect(await search(draft, 'by an ai')).toEqual(['By an AI']);
  });
});

it('Draft has no questions, whoever wants to put some there', async () => {
  const refused = { error: { code: 'inconsistent', message: expect.stringContaining('Draft') } };
  expect(await draft.ask('POST', '/questions', { title: 'Why?' })).toMatchObject(refused);
  expect(await draft.ask('POST', '/subpages', { name: 'Java', of: 'questions' })).toMatchObject(
    refused,
  );
  await expect(draft.store([question('qst_1')])).rejects.toThrow('Draft has no questions');
  const { id } = await draft.ask<{ id: string }>('POST', '/workspaces', {});
  const records = [question('qst_1').value];
  const imported = { table: 'questions', part: 'records', records };
  expect(await draft.ask('POST', `/workspaces/${id}/import`, imported)).toMatchObject(refused);
  expect(await draft.ask('GET', '/questions')).toMatchObject({ total: 0 });
  // Deleting is no question, and neither is a page for boards.
  expect(await draft.ask('POST', '/subpages', { name: 'Java', of: 'boards' })).toMatchObject({
    of: 'boards',
  });
});

describe('an AI', () => {
  it('can use every tool for both, or the tool says why not', () => {
    const forgotten = TOOLS.filter(
      ({ input, isOnlyForMain }) => !isOnlyForMain && !('workspace' in input.shape),
    );
    expect(forgotten.map(({ name }) => name)).toEqual([]);
  });

  it('works in the main workspace, and in Draft when it says so or has an address of it', async () => {
    const ai = await startWriter();
    const { concepts } = await ai.use<{ concepts: { id: string; url: string }[] }>(
      'save_concepts',
      { workspace: 'draft', concepts: [{ title: 'Lãi kép 📈', markdown: 'Một\n\nHai' }] },
    );
    const { id, url } = concepts[0]!;
    expect(url).toBe(`http://localhost/draft/concepts/${id}`);
    expect((await program.ask('GET', `/concepts/${id}`)).error?.code).toBe('not_found');

    const read = await ai.use<{ id: string; title: string; workspace: string; url: string }>(
      'fetch',
      { job: undefined, id: url },
    );
    expect(read).toMatchObject({ id, title: 'Lãi kép 📈', workspace: 'draft', url });
    const page = await ai.use('fetch', { job: undefined, id: 'http://localhost/draft/trash' });
    expect(page).toMatchObject({ url: 'http://localhost/draft/trash' });

    const { error } = await ai.use('fetch', { job: undefined, id });
    expect(error).toContain('If it is in Draft, send `workspace`: "draft"');
    const { error: other } = await ai.use('save_questions', {
      workspace: 'draft',
      questions: [{ title: 'Why?' }],
    });
    expect(other).toContain('workspace');
  });

  it('is undone in the workspace in which it has done something', async () => {
    const ai = await startWriter();
    for (const workspace of ['main', 'draft']) {
      await ai.use('save_concepts', { workspace, concepts: [{ title: workspace }] });
    }
    const jobs = await draft.ask<{ items: { id: string }[] }>('GET', '/ai-activity');
    expect(jobs.items).toHaveLength(1);
    const job = jobs.items[0]!.id;
    expect((await ai.use('undo_ai_job', { job })).error).toContain('Draft');
    await ai.use('undo_ai_job', { job, workspace: 'draft' });
    expect(await draft.ask('GET', '/concepts')).toMatchObject({ total: 0 });
    expect(await program.ask('GET', '/concepts')).toMatchObject({ items: [{ title: 'main' }] });
  });
});

it('a text keeps its earlier versions and its trash in Draft, too', async () => {
  await draft.store([text('doc_a', 'Một'), concept('cpt_a', { documentId: 'doc_a' })]);
  await draft.ask('POST', '/documents/cpt_a/blocks', { markdown: 'Hai' });
  await draft.ask('DELETE', '/concepts/cpt_a');
  const { id } = await draft.ask<{ id: string }>('GET', '/workspace');
  const { entries } = await draft.ask<{ entries: { step: string }[] }>(
    'GET',
    `/workspaces/${id}/trash`,
  );
  expect(entries).toHaveLength(1);
  await draft.ask('POST', `/trash/${entries[0]!.step}/restore`);
  expect(await draft.ask('GET', '/documents/cpt_a')).toMatchObject({
    markdown: 'Một\n\nHai\n',
  });
});
