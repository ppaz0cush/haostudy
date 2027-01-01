import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { FoundPage, RecordChange } from '@/contract';
import { BASES, SPACES, type Space } from '@/domain';
import { TOOLS } from '../ai/tools';
import { LIST_KINDS } from '../ai/lists';
import { signedInClient } from '../testing/client';
import { startWriter } from '../testing/ai-writer';
import { ONE_OF_EACH, storeOneOfEach } from '../testing/one-of-each';
import { readApi } from '../testing/openapi';
import { startProgram, type Program } from '../testing/program';
import { concept, question, text } from '../testing/records';
import { whyNever } from './spaces';

type Other = Awaited<ReturnType<Program['startDraft']>>;

let program: Program;
let draft: Other;
let wiki: Other;
/** A program in each workspace. The compiler asks for a new one. */
let programs: Readonly<Record<Space, Other>>;
beforeEach(async () => {
  program = await startProgram();
  draft = await program.startDraft();
  wiki = await program.startWiki();
  programs = {
    main: program,
    draft,
    wiki,
    tech: await program.startTech(),
    life: await program.startLife(),
  };
});

const search = async ({ ask }: Pick<Program, 'ask'>, query: string) => {
  // Each request prepares some of the texts.
  for (;;) {
    const page = await ask<FoundPage>('GET', `/search?query=${query}&partial=no`);
    if (!page.isIncomplete) return page.items.map(({ title }) => title);
  }
};

describe('nothing in one workspace is found in another', () => {
  /** Something of every record, and of what was deleted and changed. The main workspace has all of it. */
  const WORDS =
    'Cache-aside, Reads the cache first, Caching, Reading fast, In memory, Basics, When to use a cache?, Think of writes, Đọc trước, Máy chủ, sơ đồ, Để ôn, Gone for now, Only this job'.split(
      ', ',
    );
  /** What the others have in its place, where they can have it. The same questions find it. */
  const wordIn = (space: Space, word: string) =>
    space === 'main' ? word : `(${WORDS.indexOf(word)}) cache, gone, ${space}`;
  const NOT_IN_NEW = [
    'When to use a cache?',
    'Think of writes',
    'Reading fast',
    'In memory',
    'Basics',
    'Để ôn',
  ];
  const MISSING: Readonly<Record<Space, readonly string[]>> = {
    main: [],
    draft: ['When to use a cache?', 'Think of writes'],
    wiki: ['When to use a cache?', 'Think of writes', 'Reading fast', 'In memory'],
    tech: NOT_IN_NEW,
    life: NOT_IN_NEW,
  };
  /** The ids are the same everywhere, so that whoever only asks for an id gets the wrong one. */
  const IDS = [...Object.values(ONE_OF_EACH).map(({ id }) => id), 'cpt_gone'];

  const expected = SPACES.map((space) => [
    space,
    WORDS.filter((word) => !MISSING[space].includes(word)).map((word) => wordIn(space, word)),
  ]);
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
    expect(await wordsIn(answersIn)).toEqual(expected);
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
        ...LIST_KINDS.map((kind) => ({ kind, boardId: 'brd_1' })),
      ],
      get_graph: [{ of: 'cpt_1' }],
      read_text: IDS.map((id) => ({ id })),
      get_file: [{ id: 'att_1' }],
      get_history: IDS.map((id) => ({ id })),
      preview_deletion: [{ boardIds: ['brd_1'] }],
      list_ai_activity: [{}, ...jobs.map((job) => ({ job }))],
    };
    const reading = TOOLS.filter(
      ({ effect, isOnlyForMain }) => effect === 'reads' && !isOnlyForMain,
    );
    const answersIn = async (space: Space) => {
      const workspace = space === 'main' ? undefined : space;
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

it('the search keeps the prepared texts of all, whichever is asked', async () => {
  await program.create('/concepts', { title: 'Kafka 🎯', description: 'only here' });
  expect(await search(program, 'only')).toEqual(['Kafka 🎯']);
  // The others begin with nothing, and still leave alone what is there.
  expect(await search(draft, 'only')).toEqual([]);
  expect(await search(wiki, 'only')).toEqual([]);
  await draft.create('/concepts', { title: 'Lãi kép', description: 'only in Draft' });
  await wiki.create('/concepts', { title: 'URL shortener', description: 'only in the Wiki' });
  // If somebody prepared them again, this would be gone.
  await env.DB.prepare("UPDATE search_texts SET title = title || ' (kept)'").run();
  const titles = () =>
    env.DB.prepare('SELECT title FROM search_texts ORDER BY title')
      .all<{ title: string }>()
      .then(({ results }) => results.map(({ title }) => title));
  for (let round = 0; round < 2; round++) {
    expect(await search(draft, 'only')).toEqual(['Lãi kép']);
    expect(await search(wiki, 'only')).toEqual(['URL shortener']);
    expect(await search(program, 'only')).toEqual(['Kafka 🎯']);
  }
  expect(await titles()).toEqual(['kafka 🎯 (kept)', 'lai kep', 'url shortener']);
});

describe('a request about one workspace', () => {
  const statuses = () =>
    env.DB.prepare('SELECT status, id FROM workspaces')
      .all<{ id: string; status: string }>()
      .then(({ results }) => Object.fromEntries(results.map(({ id, status }) => [status, id])));
  /** The same browser, on the pages of each workspace. */
  const browsers = async () => ({
    main: await signedInClient(),
    draft: await signedInClient({ base: BASES.draft.api }),
    wiki: await signedInClient({ base: BASES.wiki.api }),
    tech: await signedInClient({ base: BASES.tech.api }),
    life: await signedInClient({ base: BASES.life.api }),
  });

  it('cannot save, replace or delete another one, whatever id it names', async () => {
    const before = await statuses();
    expect(before).toEqual({
      current: program.workspaceId,
      'draft-current': draft.workspaceId,
      'current-wiki': wiki.workspaceId,
      'current-tech': programs.tech.workspaceId,
      'current-life': programs.life.workspaceId,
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
    ['draft', 'draft-current', 'draft-kept'],
    ['wiki', 'current-wiki', 'kept-wiki'],
    ['tech', 'current-tech', 'kept-tech'],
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
    const first = await send(draft);
    expect(await send(draft)).toEqual(first);
    // The key belongs to a request about Draft, so this has to be a mistake.
    for (const other of [program, wiki, programs.tech, programs.life]) {
      expect((await send(other)).error?.message).toContain('already used for another request');
    }

    const ai = await startWriter();
    const concepts = [{ title: 'By an AI' }];
    await ai.use('save_concepts', { concepts });
    for (const workspace of SPACES.filter((space) => space !== 'main')) {
      const { repeated } = await ai.use('save_concepts', { concepts, workspace });
      expect(repeated).toBeUndefined();
    }
    for (const space of SPACES) {
      expect(await search(programs[space], 'by an ai')).toEqual(['By an AI']);
    }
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

describe('the Wiki has only texts, whoever wants to put something else there', () => {
  const refused = {
    error: {
      code: 'inconsistent',
      message: expect.stringContaining('The Wiki has no questions, boards or connections'),
    },
  };

  it.each([
    ['/questions', { title: 'Why?' }],
    ['/connection-kinds', { name: 'uses' }],
    ['/subpages', { name: 'Java', of: 'questions' }],
    ['/subpages', { name: 'Java', of: 'boards' }],
    ['/views', { name: 'To practice', of: 'questions' }],
    ['/views', { name: 'All', of: 'boards' }],
  ])('a program that creates it: %s %o', async (path, content) => {
    expect(await wiki.ask('POST', path, content)).toMatchObject(refused);
    expect(await wiki.ask('GET', path)).toMatchObject({ items: [], total: 0 });
  });

  it('the app, and whoever restores a backup', async () => {
    const { ask: askAsUser } = await signedInClient({ base: BASES.wiki.api });
    const { id } = await askAsUser<{ id: string }>('POST', '/workspaces', {});
    const { concepts: _, ...others } = ONE_OF_EACH;
    const { subpages, savedViews } = others;
    const impossible = (['questions', 'boards'] as const).flatMap((scope) => [
      ['subpages', { ...subpages, scope, parentId: null }] as const,
      ['savedViews', { ...savedViews, scope }] as const,
    ]);
    const never = (
      [
        'questions',
        'questionReviews',
        'attempts',
        'boards',
        'boardFrames',
        'boardNodes',
        'relationships',
        'relationshipTypes',
      ] as const
    ).map((table) => [table, ONE_OF_EACH[table]] as const);
    for (const [table, value] of [...never, ...impossible]) {
      const change = { table, id: value.id, value } as RecordChange;
      await expect(wiki.store([concept('cpt_1'), change]), table).rejects.toThrow('only for texts');
      expect(
        await askAsUser('POST', `/workspaces/${id}/import`, {
          table,
          part: 'records',
          records: [value],
        }),
        table,
      ).toMatchObject(refused);
    }
    // Nothing of a refused step was stored.
    expect(await wiki.ask('GET', '/concepts')).toMatchObject({ total: 0 });
  });

  it('an AI, which hears it instead of an empty answer', async () => {
    const ai = await startWriter();
    const no = 'The Wiki has no questions, boards or connections';
    const tried: [string, object][] = [
      ['save_board', { id: 'brd_1', name: 'Overview' }],
      ['save_connection_kind', { name: 'uses' }],
      ['get_graph', { of: 'cpt_1' }],
      ['save_subpage', { name: 'Java', of: 'questions' }],
      ['save_view', { name: 'All', of: 'boards' }],
    ];
    for (const [tool, input] of tried) {
      const job = tool === 'get_graph' ? undefined : 'Test';
      const { error } = await ai.use(tool, { ...input, job, workspace: 'wiki' });
      expect(error, tool).toContain(no);
    }
    const listed = async (kind: string, workspace: string) =>
      ai.use<{ note?: string }>('list_records', { job: undefined, kind, workspace });
    const empty = { items: [], note: expect.stringContaining(no) };
    const NEVER = 'questions reviews attempts boards board_nodes board_frames connections';
    for (const kind of [...NEVER.split(' '), 'connection_kinds']) {
      expect(await listed(kind, 'wiki'), kind).toMatchObject(empty);
    }
    expect((await listed('questions', 'draft')).note).toContain('Draft has no questions');
    expect((await listed('boards', 'draft')).note).toBeUndefined();
    expect((await listed('concepts', 'wiki')).note).toBeUndefined();
  });
});

describe('Tech and Life have only the new records, whoever wants to put something else there', () => {
  const because = 'Tech and Life have no questions, boards, templates, views and subpages';
  const refused = { error: { code: 'inconsistent', message: expect.stringContaining(because) } };
  const OLD = [
    'questions',
    'questionReviews',
    'attempts',
    'boards',
    'boardFrames',
    'boardNodes',
    'savedViews',
    'subpages',
    'templates',
  ] as const;

  it.each(['tech', 'life'] as const)('the app, programs and a backup: %s', async (space) => {
    const { ask, store } = programs[space];
    const { ask: askAsUser } = await signedInClient({ base: BASES[space].api });
    const { id } = await askAsUser<{ id: string }>('POST', '/workspaces', {});
    for (const table of OLD) {
      const value = ONE_OF_EACH[table];
      const change = { table, id: value.id, value } as RecordChange;
      await expect(store([concept('cpt_1'), change]), table).rejects.toThrow(because);
      const records = { table, part: 'records', records: [value] };
      const answer = await askAsUser('POST', `/workspaces/${id}/import`, records);
      expect(answer, table).toMatchObject(refused);
    }
    for (const [path, content] of [
      ['/questions', { title: 'Why?' }],
      ['/subpages', { name: 'Java', of: 'concepts' }],
      ['/views', { name: 'All', of: 'concepts' }],
      ['/templates', { name: 'Design' }],
    ] as const) {
      expect(await ask('POST', path, content), path).toMatchObject(refused);
    }
    // Nothing of a refused step was stored.
    expect(await ask('GET', '/concepts')).toMatchObject({ total: 0 });
  });

  it('only Tech has the type of a question', async () => {
    const typed = concept('cpt_1') as { value: object };
    // This version does not know types yet, so it is asked what it says about one.
    const value = { ...typed.value, typeId: 'cho_question' };
    expect(whyNever('life', 'concepts', value)).toContain('Life has no questions');
    expect(whyNever('life', 'concepts', typed.value)).toBeNull();
    expect(whyNever('tech', 'concepts', value)).toBeNull();
  });

  it('each has kinds of connection of its own, and nobody else gets them', async () => {
    const { id } = await programs.tech.ask<{ id: string }>('POST', '/connection-kinds', {
      name: 'caches',
    });
    await programs.tech.connect(
      await programs.tech.create('/concepts', { title: 'Redis' }),
      await programs.tech.create('/concepts', { title: 'PostgreSQL' }),
      id,
    );
    expect(await programs.tech.ask('GET', '/connections')).toMatchObject({ total: 1 });
    for (const space of ['main', 'draft', 'life'] as const) {
      const { error } = await programs[space].ask('GET', `/connection-kinds/${id}`);
      expect(error?.code, space).toBe('not_found');
    }
  });

  it('an AI, which hears it instead of an empty answer', async () => {
    const ai = await startWriter();
    for (const workspace of ['tech', 'life']) {
      for (const [tool, input] of [
        ['save_board', { id: 'brd_1', name: 'Overview' }],
        ['save_subpage', { name: 'Java', of: 'concepts' }],
        ['save_view', { name: 'All', of: 'concepts' }],
        ['save_template', { name: 'Design' }],
      ] as const) {
        expect((await ai.use(tool, { ...input, workspace })).error, tool).toContain(because);
      }
      for (const kind of ['questions', 'boards', 'subpages', 'views', 'templates']) {
        const answer = await ai.use('list_records', { job: undefined, kind, workspace });
        expect(answer, kind).toMatchObject({ items: [], note: expect.stringContaining(because) });
      }
      for (const kind of ['concepts', 'topics', 'connections', 'connection_kinds']) {
        const answer = await ai.use('list_records', { job: undefined, kind, workspace });
        expect(answer, kind).not.toHaveProperty('note');
      }
    }
  });
});

describe('an AI', () => {
  it('can use every tool for all of them, or the tool says why not', () => {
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
    expect(error).toContain(
      'If it is in Draft or in the Wiki, send `workspace`: "draft" or "wiki"',
    );
    for (const workspace of ['draft', 'wiki']) {
      const { error: other } = await ai.use('save_questions', {
        workspace,
        questions: [{ title: 'Why?' }],
      });
      expect(other).toContain('Only the main workspace has questions');
    }
  });

  it('works in the Wiki with all that it has, also when only an address says so', async () => {
    const ai = await startWriter();
    const inWiki = async <T extends object = { id: string; url: string }>(
      tool: string,
      input: object,
    ) => {
      const answer = await ai.use<T & { workspace?: string }>(tool, {
        workspace: 'wiki',
        ...input,
      });
      expect(answer, tool).toMatchObject({ workspace: 'wiki' });
      return answer;
    };
    const tag = await inWiki('save_topic', { name: 'Hệ thống' });
    const page = await inWiki('save_subpage', { name: 'Thanh toán', of: 'concepts' });
    await inWiki('save_view', { name: 'Tất cả', of: 'concepts', topicIds: [tag.id] });
    await inWiki('save_template', { name: 'Design', markdown: '## Yêu cầu' });
    const { concepts } = await inWiki<{ concepts: { id: string; url: string; version: string }[] }>(
      'save_concepts',
      {
        concepts: [
          { title: 'URL shortener 🔗', topicIds: [tag.id], subpageIds: [page.id], markdown: 'Một' },
        ],
      },
    );
    const { id, url } = concepts[0]!;
    expect(url).toBe(`http://localhost/wiki/concepts/${id}`);

    const byAddress = { workspace: undefined, job: undefined, id: url };
    const { version } = await inWiki<{ version: string }>('read_text', byAddress);
    await inWiki('edit_text', {
      id,
      version,
      changes: [{ action: 'replace_everything', markdown: 'Hai' }],
    });
    expect(await inWiki('fetch', byAddress)).toMatchObject({ id, url });
    expect(await wiki.ask('GET', `/documents/${id}`)).toMatchObject({ markdown: 'Hai\n' });
    // An address is more exact than what is said beside it.
    expect(await inWiki('fetch', { ...byAddress, workspace: 'draft' })).toMatchObject({ id });
    const { error } = await ai.use('fetch', { job: undefined, id, workspace: 'draft' });
    expect(error).toContain('This was about Draft');
    const { error: gone } = await ai.use('fetch', { job: undefined, id: `${url}x` });
    expect(gone).toContain('This was about the Wiki');
    for (const other of [program, draft]) {
      expect(await other.ask('GET', '/concepts')).toMatchObject({ total: 0 });
      expect(await other.ask('GET', '/topics')).toMatchObject({ total: 0 });
    }
  });

  it('is undone in the workspace in which it has done something', async () => {
    const ai = await startWriter();
    for (const workspace of SPACES) {
      await ai.use('save_concepts', { workspace, concepts: [{ title: workspace }] });
    }
    for (const workspace of SPACES.filter((space) => space !== 'main')) {
      const { ask } = programs[workspace];
      const { items } = await ask<{ items: { id: string }[] }>('GET', '/ai-activity');
      expect(items).toHaveLength(1);
      const job = items[0]!.id;
      expect((await ai.use('undo_ai_job', { job })).error).toContain('send `workspace`');
      await ai.use('undo_ai_job', { job, workspace });
      expect(await ask('GET', '/concepts')).toMatchObject({ total: 0 });
    }
    expect(await program.ask('GET', '/concepts')).toMatchObject({ items: [{ title: 'main' }] });
  });
});

it.each(['draft', 'wiki', 'tech', 'life'] as const)(
  'a text keeps its earlier versions and its trash there, too: %s',
  async (space) => {
    const { store, ask, workspaceId } = programs[space];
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
  },
);
