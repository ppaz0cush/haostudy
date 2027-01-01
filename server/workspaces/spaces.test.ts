import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { FoundPage } from '@/contract';
import { BASES, SPACES, type Space } from '@/domain';
import { TOOLS } from '../ai/tools';
import { LIST_KINDS } from '../ai/lists';
import { signedInClient } from '../testing/client';
import { startWriter } from '../testing/ai-writer';
import { ONE_OF_EACH, storeOneOfEach } from '../testing/one-of-each';
import { readApi } from '../testing/openapi';
import { startProgram, type Program } from '../testing/program';
import { concept, text } from '../testing/records';
import { whyNever } from './spaces';

let program: Program;
let life: Awaited<ReturnType<Program['startLife']>>;
/** A program in each workspace. */
let programs: Readonly<Record<Space, typeof life>>;
beforeEach(async () => {
  program = await startProgram();
  life = await program.startLife();
  programs = { tech: program, life };
});

const search = async ({ ask }: Pick<Program, 'ask'>, query: string) => {
  // Each request prepares some of the texts.
  for (;;) {
    const page = await ask<FoundPage>('GET', `/search?query=${query}&partial=no`);
    if (!page.isIncomplete) return page.items.map(({ title }) => title);
  }
};

describe('nothing in one workspace is found in another', () => {
  /** Something of every record, and of what was deleted and changed. Tech has all of it. */
  const WORDS =
    'Cache-aside, Caching, From a book, The writes, for reading, Only when it is cold, Source, paper, Reading, Papers, Đọc trước, sơ đồ, Gone for now, Only this job'.split(
      ', ',
    );
  /** What Life has in its place. The same questions find it. */
  const wordIn = (space: Space, word: string) =>
    space === 'tech' ? word : `(${WORDS.indexOf(word)}) cache, gone, ${space}`;
  /** The ids are the same everywhere, so that whoever only asks for an id gets the wrong one. */
  const IDS = [...Object.values(ONE_OF_EACH).map(({ id }) => id), 'cpt_gone'];

  const expected = SPACES.map((space) => [space, WORDS.map((word) => wordIn(space, word))]);
  /** What the answers in each workspace say of all of them. */
  const wordsIn = async (answersIn: (space: Space) => Promise<readonly string[]>) => {
    const words = SPACES.flatMap((space) => WORDS.map((word) => wordIn(space, word)));
    const found: [Space, string[]][] = [];
    for (const space of SPACES) {
      const answers = await answersIn(space);
      found.push([space, words.filter((word) => answers.some((answer) => answer.includes(word)))]);
    }
    return found;
  };

  beforeEach(async () => {
    for (const space of SPACES) {
      const { store, ask } = programs[space];
      await storeOneOfEach(programs[space], space, (json) =>
        WORDS.reduce((result, word) => result.replaceAll(word, wordIn(space, word)), json),
      );
      await store([concept('cpt_gone', { title: wordIn(space, 'Gone for now') })]);
      await ask('DELETE', '/concepts/cpt_gone', undefined, {
        'X-HaoStudy-Job': wordIn(space, 'Only this job'),
      });
    }
  });

  it('by any route', async () => {
    const { all } = await readApi();
    // The app names the workspace itself there, and what is about access and settings is the same for all.
    const isAboutOne = (route: string) =>
      !/^GET \/(workspaces?|account|backup|settings)\b/.test(route);
    const routes = all.map(({ route }) => route).filter((route) => route.startsWith('GET '));
    const addresses = routes.filter(isAboutOne).flatMap((route) => {
      const path = `${route.slice(4)}?query=cache&of=cpt_1&q=cache`;
      return path.includes('{') ? IDS.map((id) => path.replaceAll(/\{\w+\}/g, id)) : [path];
    });
    // Some of these questions are not known to a route, and it says so.
    const answersIn = async (space: Space) => {
      const answers: string[] = [];
      for (const address of addresses) {
        for (const path of [
          address,
          address.split('?')[0]!,
          address.replace(/\?.*/, '?of=cpt_1'),
        ]) {
          answers.push(await (await programs[space].send('GET', path)).text());
        }
      }
      return answers;
    };
    // Whatever is there has to be found, too. Otherwise this test would look in the wrong places.
    // Nothing is practiced in Life, so a route does not say what was missed there.
    const told = SPACES.map((space) => [
      space,
      WORDS.filter((word) => space === 'tech' || word !== 'The writes').map((word) =>
        wordIn(space, word),
      ),
    ]);
    expect(await wordsIn(answersIn)).toEqual(told);
  });

  it('by any tool of an AI', async () => {
    const ai = await startWriter();
    const jobs: string[] = [];
    for (const workspace of SPACES) {
      const { items } = await ai.use<{ items: { id: string }[] }>('list_ai_activity', {
        job: undefined,
        workspace,
      });
      jobs.push(...items.map(({ id }) => id));
    }
    expect(new Set(jobs).size).toBe(SPACES.length);
    const inputs: Record<string, object[]> = {
      search: [{ query: 'cache' }, { query: 'gone' }],
      fetch: IDS.map((id) => ({ id })),
      list_records: [
        ...LIST_KINDS.map((kind) => ({ kind })),
        ...LIST_KINDS.map((kind) => ({ kind, of: 'cpt_1' })),
        ...LIST_KINDS.map((kind) => ({ kind, conceptId: 'cpt_1' })),
      ],
      get_graph: [{ of: 'cpt_1' }],
      read_text: IDS.map((id) => ({ id })),
      get_file: [{ id: 'att_1' }],
      get_history: IDS.map((id) => ({ id })),
      preview_deletion: [{ conceptIds: ['cpt_1'] }],
      list_ai_activity: [{}, ...jobs.map((job) => ({ job }))],
    };
    const reading = TOOLS.filter(({ effect, isForAll }) => effect === 'reads' && !isForAll);
    const answersIn = async (space: Space) => {
      const workspace = space === 'tech' ? undefined : space;
      const answers: string[] = [];
      for (const { name } of reading) {
        for (const input of inputs[name] ?? [{}]) {
          answers.push(JSON.stringify(await ai.use(name, { job: undefined, ...input, workspace })));
        }
      }
      return answers;
    };
    expect(await wordsIn(answersIn)).toEqual(expected);
  });
});

it('the search keeps the prepared texts of both, whichever is asked', async () => {
  const add = ({ create }: typeof life, title: string, markdown: string) =>
    create('/concepts', { title, document: { markdown } });
  await add(program, 'Kafka 🎯', 'only here');
  expect(await search(program, 'only')).toEqual(['Kafka 🎯']);
  // Life begins with nothing, and still leaves alone what is there.
  expect(await search(life, 'only')).toEqual([]);
  await add(life, 'Lãi kép', 'only in Life');
  // If somebody prepared them again, this would be gone.
  await env.DB.prepare(
    "UPDATE search_texts SET title = title || ' (kept)' WHERE title <> ''",
  ).run();
  for (let round = 0; round < 2; round++) {
    expect(await search(life, 'only')).toEqual(['Lãi kép']);
    expect(await search(program, 'only')).toEqual(['Kafka 🎯']);
  }
  const { results } = await env.DB.prepare(
    "SELECT title FROM search_texts WHERE table_name = 'concepts' ORDER BY title",
  ).all<{ title: string }>();
  expect(results.map(({ title }) => title)).toEqual(['kafka 🎯 (kept)', 'lai kep']);
});

describe('a request about one workspace', () => {
  const statuses = () =>
    env.DB.prepare('SELECT status, id FROM workspaces')
      .all<{ id: string; status: string }>()
      .then(({ results }) => Object.fromEntries(results.map(({ id, status }) => [status, id])));
  /** The same browser, on the pages of each workspace. */
  const browsers = async () => ({
    tech: await signedInClient(),
    life: await signedInClient({ base: BASES.life.api }),
  });

  it('cannot save, replace or delete another one, whatever id it names', async () => {
    const before = await statuses();
    expect(before).toEqual({
      current: program.workspaceId,
      'current-life': life.workspaceId,
    });
    const clients = await browsers();
    const change = concept('cpt_new');
    for (const here of SPACES) {
      for (const there of SPACES.filter((space) => space !== here)) {
        const path = `/workspaces/${programs[there].workspaceId}`;
        const since = await programs[there].ask('GET', '/workspace');
        const batch = { since, batch: crypto.randomUUID(), changes: [change] };
        const tried: [string, string, object?][] = [
          ['POST', `${path}/changes`, batch],
          ['POST', `${path}/activate`, { counts: {} }],
          ['POST', `${path}/import`, { table: 'topics', part: 'records', records: [] }],
          ['POST', `${path}/trash/purge`, { until: 1, keep: [] }],
          ['DELETE', path],
        ];
        for (const [method, at, body] of tried) {
          const { status } = await clients[here].send(method, at, body);
          expect([404, 409], `${here}: ${method} ${at} of ${there}`).toContain(status);
        }
      }
    }
    expect(await statuses()).toEqual(before);
    for (const space of SPACES) {
      const { error } = await programs[space].ask('GET', '/concepts/cpt_new');
      expect(error?.code).toBe('not_found');
    }
  });

  it.each([
    ['tech', 'current', 'kept'],
    ['life', 'current-life', 'kept-life'],
  ] as const)('puts aside and brings back only its own data: %s', async (space, current, kept) => {
    const before = await statuses();
    const { [space]: client } = await browsers();
    const { ask, create, workspaceId } = programs[space];
    await create('/concepts', { title: 'Ý tưởng' });
    const { id } = await client.ask<{ id: string }>('POST', '/workspaces', {});
    await client.ask('POST', `/workspaces/${id}/activate`, { counts: {} });
    expect(await statuses()).toEqual({ ...before, [current]: id, [kept]: workspaceId });
    for (const other of SPACES) {
      const answer = await programs[other].ask<{ kept: { id: string }[] }>('GET', '/workspace');
      expect(answer.kept.map((one) => one.id)).toEqual(other === space ? [workspaceId] : []);
    }
    await client.ask('POST', `/workspaces/${workspaceId}/activate`, { counts: {} });
    expect(await ask('GET', '/concepts')).toMatchObject({ items: [{ title: 'Ý tưởng' }] });
  });

  it('is not taken for the same request about another one', async () => {
    const send = ({ ask }: Pick<Program, 'ask'>) =>
      ask('POST', '/concepts', { title: 'Same' }, { 'Idempotency-Key': 'the-same-key' });
    const first = await send(life);
    expect(await send(life)).toEqual(first);
    // The key belongs to a request about Life, so this has to be a mistake.
    expect((await send(program)).error?.message).toContain('already used for another request');

    const ai = await startWriter();
    const concepts = [{ title: 'By an AI' }];
    await ai.use('save_concepts', { concepts });
    const { repeated } = await ai.use('save_concepts', { concepts, workspace: 'life' });
    expect(repeated).toBeUndefined();
    for (const space of SPACES) {
      expect(await search(programs[space], 'by an ai')).toEqual(['By an AI']);
    }
  });
});

describe('Life has nothing to practice, whoever wants to put it there', () => {
  const because = 'Life has no questions and no results';
  const refused = { error: { code: 'inconsistent', message: expect.stringContaining(because) } };

  it('the app, and whoever restores a backup', async () => {
    const { ask: askAsUser } = await signedInClient({ base: BASES.life.api });
    const { id } = await askAsUser<{ id: string }>('POST', '/workspaces', {});
    const question = concept('cpt_why', { typeId: 'cho_question' });
    const result = { ...ONE_OF_EACH.practiceResults, conceptId: 'cpt_1' };
    const never = [question, { table: 'practiceResults', id: result.id, value: result } as const];
    for (const change of never) {
      const { table, value } = change;
      await expect(life.store([concept('cpt_1'), change]), table).rejects.toThrow(because);
      const records = { table, part: 'records', records: [value] };
      const answer = await askAsUser('POST', `/workspaces/${id}/import`, records);
      expect(answer, table).toMatchObject(refused);
    }
    // Nothing of a refused step was stored.
    expect(await life.ask('GET', '/concepts')).toMatchObject({ total: 0 });
  });

  it('a program, and an AI, which hears it instead of an empty answer', async () => {
    const title = 'Why?';
    const { error } = await life.ask('POST', '/concepts', { title, type: 'question' });
    expect(error?.message).toContain(because);
    const ai = await startWriter();
    const asked = await ai.use('save_concepts', {
      workspace: 'life',
      concepts: [{ title, type: 'question' }],
    });
    expect(asked.error).toContain(because);
    const list = async (kind: string, workspace: string) =>
      ai.use('list_records', { job: undefined, kind, conceptId: 'cpt_1', workspace });
    expect(await list('results', 'life')).toMatchObject({
      items: [],
      note: expect.stringContaining(because),
    });
    expect(whyNever('tech', 'practiceResults')).toBeNull();
  });
});

it('only the kinds of line are the same in both, and no line is', async () => {
  const kind = { ...ONE_OF_EACH.relationshipTypes, id: 'rlt_caches', name: 'caches' };
  await program.store([{ table: 'relationshipTypes', id: kind.id, value: kind }]);
  await program.connect(
    await program.create('/concepts', { title: 'Redis' }),
    await program.create('/concepts', { title: 'PostgreSQL' }),
    kind.id,
  );
  expect(await program.ask('GET', '/lines')).toMatchObject({ total: 1 });
  expect(await life.ask('GET', '/lines')).toMatchObject({ total: 0 });
  for (const { ask } of [program, life]) {
    expect(await ask('GET', `/line-kinds/${kind.id}`)).toMatchObject({
      name: 'caches',
      lineCounts: { tech: 1, life: 0 },
    });
  }
});

describe('an AI', () => {
  it('can use every tool for all of them, or the tool says why not', () => {
    const forgotten = TOOLS.filter(
      ({ input, isForAll }) => !isForAll && !('workspace' in input.shape),
    );
    expect(forgotten.map(({ name }) => name)).toEqual([]);
  });

  it('works in Tech, and in Life when it says so or has an address of it', async () => {
    const ai = await startWriter();
    const { concepts } = await ai.use<{ concepts: { id: string; url: string }[] }>(
      'save_concepts',
      { workspace: 'life', concepts: [{ title: 'Lãi kép 📈', markdown: 'Một\n\nHai' }] },
    );
    const { id, url } = concepts[0]!;
    expect(url).toBe(`http://localhost/life/concepts/${id}`);
    expect((await program.ask('GET', `/concepts/${id}`)).error?.code).toBe('not_found');

    const fetchIt = (input: object) => ai.use('fetch', { job: undefined, ...input });
    const read = { id, title: 'Lãi kép 📈', workspace: 'life', url };
    expect(await fetchIt({ id: url })).toMatchObject(read);
    // An address is more exact than what is said beside it.
    expect(await fetchIt({ id: url, workspace: 'tech' })).toMatchObject(read);
    expect(await fetchIt({ id: 'http://localhost/life/trash' })).toMatchObject({
      url: 'http://localhost/life/trash',
    });
    expect((await fetchIt({ id })).error).toContain('If it is in Life, send `workspace`: "life"');
    expect((await fetchIt({ id: `${url}x` })).error).toContain('This was about Life');
  });

  it('is undone in the workspace in which it has done something', async () => {
    const ai = await startWriter();
    for (const workspace of SPACES) {
      await ai.use('save_concepts', { workspace, concepts: [{ title: workspace }] });
    }
    const { items } = await life.ask<{ items: { id: string }[] }>('GET', '/ai-activity');
    expect(items).toHaveLength(1);
    const job = items[0]!.id;
    expect((await ai.use('undo_ai_job', { job })).error).toContain('send `workspace`');
    await ai.use('undo_ai_job', { job, workspace: 'life' });
    expect(await life.ask('GET', '/concepts')).toMatchObject({ total: 0 });
    expect(await program.ask('GET', '/concepts')).toMatchObject({ items: [{ title: 'tech' }] });
  });
});

it('a text keeps its earlier versions and its trash in Life, too', async () => {
  const { store, ask, workspaceId } = life;
  await store([text('doc_a', 'Một'), concept('cpt_a', { documentId: 'doc_a' })]);
  await ask('POST', '/documents/cpt_a/blocks', { markdown: 'Hai' });
  await ask('DELETE', '/concepts/cpt_a');
  const { entries } = await ask<{ entries: { step: string }[] }>(
    'GET',
    `/workspaces/${workspaceId}/trash`,
  );
  expect(entries).toHaveLength(1);
  await ask('POST', `/trash/${entries[0]!.step}/restore`);
  expect(await ask('GET', '/documents/cpt_a')).toMatchObject({ markdown: 'Một\n\nHai\n' });
});
