import { beforeEach, describe, expect, it } from 'vitest';
import { startAi } from '../../testing/ai';
import { startProgram, type Program } from '../../testing/program';
import { concept as conceptRecord } from '../../testing/records';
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
    const board = await program.create('/boards', { name: 'Overview' });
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
      // The website, while this server runs on another address.
      [`https://notes.example/concepts/${concept}?peek=question%3A${question}`, question],
      [`http://localhost/knowledge?q=cache&peek=concept:${concept}:${block}`, concept],
      [`http://localhost/explore/${concept}?depth=2&direction=outgoing&labels=1`, concept],
      [`/topics/${topic}/graph`, topic],
      [`/questions/${question}`, question],
      [`/boards/${board}?focus=${concept}`, board],
      [`/knowledge/pages/${subpage}`, subpage],
      ['http://localhost/revision/practice?topic=a', '/revision/practice'],
      ['/trash', '/trash'],
      ['http://localhost/', '/'],
    ];
    for (const [given, id] of leads) expect([given, (await read(given)).id]).toEqual([given, id]);

    expect(await read(`/concepts/${concept}#${block}`)).toMatchObject({
      title: 'Bộ nhớ đệm 🚀',
      text: 'First\n\nSecond **thing**\n',
      url: `http://localhost/concepts/${concept}`,
      metadata: { type: 'concept', passage: { id: block, markdown: 'Second **thing**\n' } },
    });
    expect((await read(`/concepts/${concept}#gone`)).metadata.passage).toEqual({
      id: 'gone',
      isGone: true,
    });
    expect((await read('/trash')).text).toContain('list_trash');
    expect((await read(`/explore/${concept}`)).metadata.page.shows).toContain('get_graph');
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
    const [redis, slots] = await Promise.all(
      ['Redis Cluster', 'Hash slots'].map((title) => program.create('/concepts', { title })),
    );
    const kindId = await program.create('/connection-kinds', {
      name: 'uses',
      inverseName: 'used by',
      directed: true,
    });
    await program.create('/connections', { sourceId: redis, targetId: slots, kindId });
    const question = await program.create('/questions', {
      title: 'Why slots?',
      conceptIds: [slots],
    });
    await program.ask('PUT', `/documents/${redis}`, {
      markdown: `See [slots](/concepts/${slots})`,
    });
    await program.ask('PATCH', `/concepts/${redis}`, { archived: true });

    const { text, metadata } = await read(slots!);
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
    expect((await read(redis!)).metadata.archivedAt).toEqual(expect.any(String));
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
    const nodes = [{ conceptId: redis }, { conceptId: other }];
    const board = await program.create('/boards', { name: 'Overview', nodes });
    const { text } = await read(board);
    expect(text).toContain(`- Redis 🚀 (${redis}), Bộ nhớ đệm\n`);
    expect(text).toMatch(new RegExp(`- Sharding \\(${other}\\)(\\n|$)`));
  });

  it('puts a drawing into words', async () => {
    const scene = {
      elements: [
        { id: '1', type: 'rectangle', x: 0, y: 0 },
        { id: '2', type: 'text', x: 5, y: 5, text: 'Máy khách\n📱', containerId: '1' },
        { id: '3', type: 'rectangle', x: 300, y: 3 },
        { id: '4', type: 'text', x: 305, y: 8, text: 'Cache', containerId: '3' },
        {
          id: '5',
          type: 'arrow',
          x: 100,
          y: 4,
          startBinding: { elementId: '1' },
          endBinding: { elementId: '3' },
          endArrowhead: 'arrow',
        },
        { id: '6', type: 'text', x: 120, y: 0, text: 'GET', containerId: '5' },
        { id: '7', type: 'freedraw', x: 0, y: 400 },
        { id: '8', type: 'text', x: 0, y: 500, text: 'old', isDeleted: true },
      ],
    };
    await program.store([
      {
        table: 'drawings',
        id: 'drw_1',
        value: {
          id: 'drw_1',
          content: JSON.stringify({ format: 'excalidraw', formatVersion: 1, scene, files: {} }),
          preview: null,
          conflicts: '[]',
          plainText: '',
          createdAt: '2026-01-02T03:04:05.678Z',
          updatedAt: '2026-01-02T03:04:05.678Z',
        },
      },
    ]);
    const { text } = await read('drawing:drw_1');
    expect(text).toContain('"Máy khách 📱" → "Cache": "GET"');
    expect(text).toContain('- freedraw');
    expect(text).not.toContain('old');
  });
});
