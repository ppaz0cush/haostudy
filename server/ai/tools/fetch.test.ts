import { beforeEach, describe, expect, it } from 'vitest';
import { startAi } from '../../testing/ai';
import { startProgram, type Program } from '../../testing/program';
import { drawing, kind } from '../../testing/records';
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
    const other = await program.create('/concepts', { title: 'When to use a cache?' });
    const folder = await program.create('/folders', { name: 'Reading' });
    const view = await program.create('/table-views', { folderId: folder, name: 'Weak' });
    await program.ask('PUT', `/documents/${concept}`, { markdown: 'First\n\nSecond **thing**' });
    const { parts } = await program.ask<{ parts: { id: string }[] }>(
      'GET',
      `/documents/${concept}?format=parts`,
    );
    const block = parts[1]!.id;

    await program.store([drawing('drw_1')]);
    const leads: [string, string][] = [
      [concept, concept],
      [`/concepts/${concept}`, concept],
      [`http://localhost/concepts/${concept}#${block}`, concept],
      [`http://localhost/tech/concepts/${concept}#${block}`, concept],
      [`/tech/concepts/${concept}?drawing=drw_1`, 'drw_1'],
      // The website, while this server runs on another address.
      [`https://notes.example/concepts/${concept}?peek=concept%3A${other}`, other],
      [`http://localhost/tech/folders/${folder}?q=cache&peek=concept:${concept}:${block}`, concept],
      [`/tech/folders/${folder}`, folder],
      [`/tech/folders/${folder}?view=${view}`, view],
      [`http://localhost/tech/explore/${concept}?depth=2&direction=outgoing`, concept],
      [topic, topic],
      ['/trash', '/trash'],
      ['http://localhost/', '/'],
      ['http://localhost/tech', '/'],
      ['http://localhost/tech/trash', '/trash'],
    ];
    for (const [given, id] of leads) expect([given, (await read(given)).id]).toEqual([given, id]);

    expect(await read(`/concepts/${concept}#${block}`)).toMatchObject({
      title: 'Bộ nhớ đệm 🚀',
      text: 'First\n\nSecond **thing**\n',
      url: `http://localhost/tech/concepts/${concept}`,
      metadata: {
        kind: 'concept',
        type: 'idea',
        passage: { id: block, markdown: 'Second **thing**\n' },
      },
    });
    expect((await read(`/concepts/${concept}#gone`)).metadata.passage).toEqual({
      id: 'gone',
      isGone: true,
    });
    expect(await read('/trash')).toMatchObject({
      url: 'http://localhost/tech/trash',
      text: expect.stringContaining('list_trash'),
    });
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

  it('says how lines join a concept with others, seen from this side', async () => {
    const redis = await program.create('/concepts', { title: 'Redis Cluster' });
    const slots = await program.create('/concepts', { title: 'Hash slots' });
    const uses = kind('rlt_uses');
    await program.store([
      { ...uses, value: { ...uses.value, name: 'uses', inverseName: 'used by' } as never },
    ]);
    await program.connect(redis, slots, 'rlt_uses');
    const { text, metadata } = await read(slots);
    expect(text).toBe('The user has not written anything here yet.');
    expect(metadata.lines).toMatchObject([
      {
        reads: 'Redis Cluster uses Hash slots',
        direction: 'incoming',
        concept: { id: redis, title: 'Redis Cluster' },
      },
    ]);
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

  it('tells what is drawn, in words', async () => {
    const redis = await program.create('/concepts', { title: 'Redis 🚀' });
    const content = sceneOf([
      { id: 'phone', words: 'Máy khách' },
      { id: 'cache', words: 'Cache', x: 500, link: `/concepts/${redis}` },
      { id: 'get', type: 'arrow', from: 'phone', to: 'cache', words: 'GET' },
    ]);
    await program.store([drawing('drw_1', JSON.stringify(content))]);
    const { text } = await read('drawing:drw_1');
    expect(text).toContain('Máy khách, box');
    expect(text).toContain(redis);
    expect(text).toContain('Máy khách → Cache: GET');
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
    expect((await read('drawing:drw_1')).text).toContain('Bộ nhớ đệm');
  });
});
