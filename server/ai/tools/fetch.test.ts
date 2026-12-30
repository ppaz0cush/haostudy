import { beforeEach, describe, expect, it } from 'vitest';
import { startAi } from '../../testing/ai';
import { startProgram, type Program } from '../../testing/program';
import { concept as conceptRecord, drawing } from '../../testing/records';
import { sceneOf } from '../../testing/scene';
import { MAX_ANSWER } from '../size';

let program: Program;
let ai: Awaited<ReturnType<typeof startAi>>;
beforeEach(async () => {
  program = await startProgram();
  ai = await startAi();
});

const read = (id: string, from?: number) => ai.ask('fetch', { id, from });

describe('fetch', () => {
  it('understands every address that somebody can copy in the app', async () => {
    const concept = await program.create('/concepts', { title: 'Bộ nhớ đệm 🚀' });
    const topic = await program.create('/topics', { name: 'Caching' });
    const question = await program.create('/questions', { title: 'When to use a cache?' });
    const board = await program.makeBoard({ name: 'Overview' });
    const subpage = await program.create('/subpages', { of: 'concepts', name: 'Basics' });
    await program.ask('PUT', `/documents/${concept}`, { markdown: 'First\n\nSecond **thing**' });
    const { parts } = await program.ask<{ parts: { id: string }[] }>(
      'GET',
      `/documents/${concept}?format=parts`,
    );
    const block = parts[1]!.id;

    const leads: [string, string][] = [
      [concept, concept],
      [`/concepts/${concept}`, concept],
      [`http://localhost/concepts/${concept}#${block}`, concept],
      [`http://localhost/main/concepts/${concept}#${block}`, concept],
      [`/main/concepts/${concept}`, concept],
      // The website, while this server runs on another address.
      [`https://notes.example/concepts/${concept}?peek=question%3A${question}`, question],
      [`https://notes.example/main/questions?peek=concept:${concept}`, concept],
      [`http://localhost/knowledge?q=cache&peek=concept:${concept}:${block}`, concept],
      [`http://localhost/explore/${concept}?depth=2&direction=outgoing&labels=1`, concept],
      [`/topics/${topic}/graph`, topic],
      [`/questions/${question}`, question],
      [`/boards/${board}?focus=${concept}`, board],
      [`/knowledge/pages/${subpage}`, subpage],
      ['http://localhost/revision/practice?topic=a', '/revision/practice'],
      ['/trash', '/trash'],
      ['http://localhost/', '/'],
      ['http://localhost/main', '/'],
      ['http://localhost/main/trash', '/trash'],
    ];
    for (const [given, id] of leads) expect([given, (await read(given)).id]).toEqual([given, id]);

    expect(await read(`/concepts/${concept}#${block}`)).toMatchObject({
      title: 'Bộ nhớ đệm 🚀',
      text: 'First\n\nSecond **thing**\n',
      url: `http://localhost/main/concepts/${concept}`,
      metadata: { type: 'concept', passage: { id: block, markdown: 'Second **thing**\n' } },
    });
    expect((await read(`/concepts/${concept}#gone`)).metadata.passage).toEqual({
      id: 'gone',
      isGone: true,
    });
    expect(await read('/trash')).toMatchObject({
      url: 'http://localhost/main/trash',
      text: expect.stringContaining('list_trash'),
    });
    expect((await read(`/explore/${concept}`)).metadata.page.shows).toContain('get_graph');
  });

  it('says the topics in their order, because the first one gives the color', async () => {
    const topics = await Promise.all(
      ['One', 'Two', 'Three'].map(async (name) => ({
        id: await program.create('/topics', { name }),
        name,
      })),
    );
    // The database returns them by id.
    const wanted = topics.toSorted((a, b) => b.id.localeCompare(a.id));
    const topicIds = wanted.map(({ id }) => id);
    const question = await program.create('/questions', { title: 'Why?', topicIds });
    expect((await read(question)).metadata.topics).toEqual(wanted);
  });

  it('says what to do with what leads nowhere', async () => {
    await expect(read('cpt_unknown')).rejects.toThrow(/search .*list_trash/s);
    await expect(read('https://example.com/article/7')).rejects.toThrow(/leads to nothing/);
    await expect(read('')).rejects.toThrow(/^id: /);
  });

  it('gives a long text in parts, which together are the text without a gap', async () => {
    const id = await program.create('/concepts', { title: 'Long' });
    const line = 'Phân mảnh dữ liệu 👩‍👩‍👧‍👦 với `hash("khoá")` và "dấu ngoặc" \\ …';
    const text = Array.from({ length: 1500 }, (_, index) => `${index} ${line}`).join('\n\n');
    await program.ask('PUT', `/documents/${id}`, { markdown: text });
    const { markdown } = await program.ask<{ markdown: string }>('GET', `/documents/${id}`);

    let together = '';
    let from: number | undefined;
    for (let count = 0; count < 10; count += 1) {
      const [sent] = (await ai.call('fetch', { id, from })) as { text: string }[];
      expect(sent!.text.length).toBeLessThanOrEqual(MAX_ANSWER);
      const { text: part, metadata } = JSON.parse(sent!.text);
      together += metadata.next ? part.slice(0, part.lastIndexOf('\n\n[The text goes on.')) : part;
      if (!metadata.next) break;
      expect(part).toContain(`\`from\` ${metadata.next}`);
      from = metadata.next;
    }
    expect(together).toBe(markdown);
  });

  it('says how a concept is connected, seen from this side, and what else belongs to it', async () => {
    const redis = await program.create('/concepts', { title: 'Redis Cluster' });
    const slots = await program.create('/concepts', { title: 'Hash slots' });
    const kindId = await program.create('/connection-kinds', {
      name: 'uses',
      inverseName: 'used by',
      directed: true,
    });
    await program.connect(redis, slots, kindId);
    const question = await program.create('/questions', {
      title: 'Why slots?',
      conceptIds: [slots],
    });
    await program.ask('PUT', `/documents/${redis}`, {
      markdown: `See [slots](/concepts/${slots})`,
    });
    await program.ask('PATCH', `/concepts/${redis}`, { archived: true });

    const { text, metadata } = await read(slots);
    expect(text).toBe('The user has not written anything here yet.');
    expect(metadata).toMatchObject({
      connections: [
        {
          reads: 'Redis Cluster uses Hash slots',
          direction: 'incoming',
          concept: { id: redis, title: 'Redis Cluster', archivedAt: expect.any(String) },
        },
      ],
      questions: [{ id: question, title: 'Why slots?', confidence: null }],
    });
    expect((await read(redis)).metadata.archivedAt).toEqual(expect.any(String));
  });

  it('explains an address that leads to nothing, and knows only the sections that there are', async () => {
    for (const address of ['/api', '/api/v1/files']) {
      await expect(read(address)).rejects.toThrow('leads to nothing in HaoStudy');
    }
    for (const address of ['/settings/constructor', '/settings/__proto__', '/settings/nothing']) {
      expect(await read(address)).toMatchObject({
        title: expect.any(String),
        text: expect.any(String),
      });
    }
  });

  it('leaves out what there is no room for, and says how to get it', async () => {
    const id = await program.create('/concepts', { title: 'Hub' });
    for (let index = 0; index < 60; index += 1) {
      await program.create('/questions', {
        title: `${index} ${'x'.repeat(150)}`,
        conceptIds: [id],
      });
    }
    const { metadata } = await read(id);
    expect(metadata.questions.length).toBeLessThan(60);
    expect(metadata.more.questions).toBe(
      `${metadata.questions.length} of 60. For all of them use list_records with \`kind\` questions and \`conceptIds\``,
    );
  });

  it('can read a topic with more fundamentals than there is room for', async () => {
    const ids = Array.from({ length: 1_200 }, (_, index) => `cpt_${'x'.repeat(30)}${index}`);
    await program.store(ids.map((id) => conceptRecord(id)));
    const topic = await program.create('/topics', { name: 'All', fundamentalConceptIds: ids });
    const { text, metadata } = await read(topic);
    expect(text).toContain('[The text goes on.');
    expect(metadata.more.fundamentalConceptIds).toMatch(/ of 1200\. For all of them use list_/);
  });

  it('says what is on a board, and to which topics it belongs', async () => {
    const topic = await program.create('/topics', { name: 'Bộ nhớ đệm' });
    const redis = await program.create('/concepts', { title: 'Redis 🚀', topicIds: [topic] });
    const other = await program.create('/concepts', { title: 'Sharding' });
    const board = await program.makeBoard({ name: 'Overview' }, [redis, other]);
    const { text } = await read(board);
    expect(text).toContain(`- Redis 🚀 (${redis}), Bộ nhớ đệm\n`);
    expect(text).toMatch(new RegExp(`- Sharding \\(${other}\\)(\\n|$)`));
  });

  it('tells what is drawn, one shape or arrow in each line', async () => {
    const content = sceneOf([
      { id: 'phone', words: 'Máy khách\n📱' },
      { id: 'cache', words: 'Cache', x: 500 },
      { id: 'get', type: 'arrow', from: 'phone', to: 'cache', words: 'GET' },
    ]);
    await program.store([drawing('drw_1', JSON.stringify(content))]);
    const { text } = await read('drawing:drw_1');
    const lines = text.split('\n').filter((line: string) => line.startsWith('{'));
    expect(lines.map((line: string) => JSON.parse(line))).toMatchObject([
      { id: 'phone', kind: 'box', words: 'Máy khách\n📱', x: 0 },
      { id: 'cache', kind: 'box', words: 'Cache', x: 500 },
      { id: 'get', kind: 'arrow', from: 'phone', to: 'cache', words: 'GET' },
    ]);
  });

  it('tells the words of a drawing that another version of HaoStudy has made', async () => {
    await program.store([
      {
        table: 'drawings',
        id: 'drw_1',
        value: {
          id: 'drw_1',
          content: '{"format":"hologram","scene":{},"files":{},"plainText":"Bộ nhớ đệm"}',
          preview: null,
          conflicts: '[]',
          plainText: 'Bộ nhớ đệm',
          createdAt: '2026-01-02T03:04:05.678Z',
          updatedAt: '2026-01-02T03:04:05.678Z',
        },
      },
    ]);
    expect((await read('drawing:drw_1')).text).toContain(
      'only the words of this drawing:\n\nBộ nhớ đệm',
    );
  });
});
