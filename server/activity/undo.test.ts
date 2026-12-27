import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { TABLE_NAMES, type RecordChange, type WireRecords } from '@/contract';
import {
  addConceptToBoard,
  createQuestion,
  createRelationship,
  deleteConcepts,
  deleteTopic,
  recordReview,
  removeReview,
  updateBoardNodes,
  updateConcepts,
  updateTopic,
  type Id,
} from '@/domain';
import { createSession } from '../auth/sessions';
import { readEntry, readTrash } from '../history/trash';
import { edit } from '../shared/edit';
import { all as everything } from '../shared/selection';
import type { WorkingCopy } from '../shared/working-copy';
import { concept, drawing, removal, text, topic } from '../testing/records';
import { startProgram, type Program } from '../testing/program';
import { openJob } from './jobs';
import { takeBack, type Progress } from './undo';

let program: Program;
let session: Awaited<ReturnType<typeof createSession>>['session'];
beforeEach(async () => {
  program = await startProgram();
  ({ session } = await createSession(env.DB, 'key', 'Claude'));
});

/** An AI does something that the user has asked it for. */
async function ai<T = { id: string }>(
  method: string,
  path: string,
  content?: unknown,
  job = 'Work',
): Promise<T> {
  const answer = await program.ask<object>(method, path, content, { 'X-HaoStudy-Job': job });
  if ('error' in answer) throw new Error(JSON.stringify(answer.error));
  return answer as T;
}
const write = (id: string, markdown: string, job?: string) =>
  ai('POST', `/documents/${id}/blocks`, { markdown }, job);
const connect = (sourceId: string, targetId: string, job?: string) =>
  ai('POST', '/connections', { sourceId, targetId, kindId: 'rlt_related' }, job);

/** The user does something, or an AI for him that can do more than the routes offer. */
async function change<T>(job: string | null, action: (copy: WorkingCopy) => T): Promise<T> {
  let result: T;
  await edit(
    {
      db: env.DB,
      actor: job ? 'key: Claude' : 'browser',
      job: job ? await openJob(env.DB, session, job) : null,
      expected: null,
      repeatable: null,
    },
    {
      load: TABLE_NAMES.map((table) => everything(table)),
      change: (copy) => {
        result = action(copy);
        return {};
      },
    },
  );
  return result!;
}
const he = <T>(action: (copy: WorkingCopy) => T) => change(null, action);
/** Saves these as they are. */
const put =
  (...records: RecordChange[]) =>
  (copy: WorkingCopy) => {
    for (const { table, value } of records) copy.put(table, value as never);
  };

const idOf = async (job: string) =>
  (await env.DB.prepare('SELECT id FROM ai_jobs WHERE title = ?1').bind(job).first<string>('id'))!;

/** What stays, in words like "Kafka: needed by relationships". */
const inWords = ({ stays }: Progress) =>
  Promise.all(
    [...stays].map(async ([{ table, id }, stay]) => {
      const { because, fields = [], excerpts = [], by, job } = stay;
      const title =
        job &&
        (await env.DB.prepare('SELECT title FROM ai_jobs WHERE id = ?1')
          .bind(job)
          .first<string>('title'));
      return [
        `${table}${table === 'settings' ? ` ${id}` : ''}:`,
        because,
        ...fields,
        ...excerpts.map((excerpt) => `"${excerpt}"`),
        ...(by ? [`by ${by.collection}`] : []),
        ...(title ? [`(${title})`] : []),
      ].join(' ');
    }),
  );

async function run(job: string, isBringingBack: boolean, limit?: number): Promise<string[]> {
  const id = await idOf(job);
  const stays: string[] = [];
  for (let step = 0; step < 100; step++) {
    const progress = await takeBack(env.DB, id, isBringingBack, 'browser', limit);
    stays.push(...(await inWords(progress)));
    if (progress.left === 0) return stays.toSorted();
  }
  throw new Error('It never ends');
}
const undo = (job = 'Work', limit?: number) => run(job, false, limit);
const bringBack = (job = 'Work', limit?: number) => run(job, true, limit);

const all = async <T>(statement: string) => (await env.DB.prepare(statement).all<T>()).results;
const column = async (table: string, name: string) =>
  (await all<{ value: unknown }>(`SELECT ${name} AS value FROM ${table} ORDER BY 1`)).map(
    ({ value }) => value,
  );
const titles = () => column('concepts', 'title');
const textOf = async (id: string) =>
  env.DB.prepare('SELECT plain_text FROM documents WHERE id = ?1')
    .bind(id)
    .first<string>('plain_text');

/** A drawing as a browser saves it once it has shown it. */
function withPicture(id: string, content: string): RecordChange[] {
  const { value } = drawing(id, content);
  const createdAt = '2026-01-02T03:04:05.678Z';
  const file = { name: 'a.svg', mimeType: 'image/svg+xml', size: 1, sha256: '0', createdAt };
  const preview = { attachmentId: `att_${id}`, width: 1, height: 1, contentKey: content };
  return [
    { table: 'attachments', id: `att_${id}`, value: { id: `att_${id}`, ...file } },
    { table: 'drawings', id, value: { ...(value as WireRecords['drawings']), preview } },
  ];
}

describe('undoing on the server', () => {
  beforeEach(() =>
    program.store([
      concept('cpt_a', { title: 'Kafka', documentId: 'doc_a' }),
      text('doc_a', 'Chữ của tôi 🙂'),
      concept('cpt_b', { title: 'Redis' }),
    ]),
  );
  beforeEach(() =>
    env.DB.prepare(
      "INSERT OR IGNORE INTO files (sha256, size, stored_at) VALUES ('0', 1, '')",
    ).run(),
  );

  it('takes back everything: fields, texts, what was created and what was deleted', async () => {
    await ai('PATCH', '/concepts/cpt_a', { title: 'Kafka 4', status: 'learning' });
    await write('cpt_a', 'Something about `partitions`');
    const { id } = await ai('POST', '/concepts', {
      title: 'Consumer',
      document: { markdown: 'Reads' },
    });
    await connect(id, 'cpt_a');
    await ai('DELETE', '/concepts/cpt_b');
    await ai('POST', '/settings', { settings: { 'preferences.theme': 'dark' } });

    expect(await undo()).toEqual([]);
    expect(await titles()).toEqual(['Kafka', 'Redis']);
    expect(await column('concepts', 'status')).toEqual(['new', 'new']);
    expect(await textOf('doc_a')).toBe('Chữ của tôi 🙂');
    expect(await column('relationships', 'id')).toEqual([]);
    expect(await column('settings', 'value')).toEqual(['null']);

    expect(await undo()).toEqual([]);
    expect(await bringBack()).toEqual([]);
    expect(await titles()).toEqual(['Consumer', 'Kafka 4']);
    expect(await textOf('doc_a')).toContain('partitions');
    expect(await column('relationships', 'source_id')).toEqual([id]);
    expect(await column('settings', 'value')).toEqual(['"dark"']);

    expect(await undo()).toEqual([]);
    expect(await titles()).toEqual(['Kafka', 'Redis']);
    expect(await textOf('doc_a')).toBe('Chữ của tôi 🙂');
  });

  it('keeps what the user has written into a text that the AI has begun', async () => {
    await write('cpt_b', 'From the AI');
    const id = (await column('concepts', 'document_id')).find((owned) => owned !== 'doc_a') as Id;
    await he((copy) => {
      const { value } = text(id, '');
      const { blocks } = copy.get('documents', id) as { blocks: string };
      const mine = ['Trang một 📄', 'Trang hai `code`'].map((words, index) => ({
        ...JSON.parse((value as { blocks: string }).blocks)[0],
        id: `mine${index}`,
        content: [{ type: 'text', text: words, styles: {} }],
      }));
      copy.put('documents', {
        ...(value as object),
        blocks: JSON.stringify([...JSON.parse(blocks), ...mine]),
      } as never);
    });
    expect(await undo()).toEqual([]);
    expect(await textOf(id)).toBe('Trang một 📄\nTrang hai `code`');
    expect(await column('concepts', 'document_id')).toContain(id);
  });

  it('keeps his sentences when the AI has divided a paragraph, and names what he has deleted since', async () => {
    const paragraph = (id: string, words: string) => ({
      id,
      type: 'paragraph',
      props: {},
      content: [{ type: 'text', text: words, styles: {} }],
      children: [],
    });
    const save = (job: string | null, ...paragraphs: [id: string, words: string][]) =>
      change(job, (copy) => {
        const blocks = JSON.stringify(paragraphs.map(([id, words]) => paragraph(id, words)));
        const plainText = paragraphs.map(([, words]) => words).join('\n');
        copy.put('documents', { ...copy.get('documents', 'doc_a')!, blocks, plainText });
      });
    const [first, second] = ['Kafka lưu sự kiện theo thứ tự.', 'Tôi hay quên `offset` 🙂'];
    await save(null, ['one', `${first} ${second}`], ['two', 'Hai ba']);
    await save('Work', ['one', first], ['new', second], ['two', 'Hai']);
    await save(null, ['new', second], ['two', 'Hai']);
    await save('Work', ['new', second], ['two', 'Hai'], ['more', 'Của AI']);
    await save(null, ['new', second], ['more', 'Của AI']);
    expect(await undo()).toEqual([`documents: changed "${second}" "Hai ba"`]);
    expect(await textOf('doc_a')).toBe(second);

    await save('Other', ['new', 'Tôi hay quên']);
    await save(null, ['mine', 'Của tôi']);
    expect(await undo('Other')).toEqual([`documents: deleted "${second}"`]);
    expect(await textOf('doc_a')).toBe('Của tôi');
  });

  it('keeps something new only when somebody has worked in it, not when a browser has added a picture', async () => {
    const showing = (id: string) => [
      drawing(`drw_${id}`, '{"elements":[1]}'),
      text(`doc_${id}`, id, [`drw_${id}`]),
      concept(`cpt_${id}`, { title: id, documentId: `doc_${id}` }),
    ];
    await change('Work', put(...['shown', 'drawn', 'written'].flatMap(showing)));
    await program.store([
      ...withPicture('drw_shown', '{"elements":[1]}'),
      drawing('drw_drawn', '{"elements":[2]}'),
      text('doc_written', 'Của tôi', ['drw_written']),
    ]);
    expect(await undo()).toEqual(['concepts: changed documentId', 'concepts: changed documentId']);
    expect(await titles()).toEqual(['Kafka', 'Redis', 'drawn', 'written']);
    expect(await textOf('doc_written')).toBe('Của tôi');
    // Nothing that was written or drawn is ever deleted.
    expect(await column('documents', 'id')).toEqual([
      'doc_a',
      'doc_drawn',
      'doc_shown',
      'doc_written',
    ]);
    expect(await column('drawings', 'id')).toEqual(['drw_drawn', 'drw_shown', 'drw_written']);
  });

  /** Three connected concepts on a new board. */
  async function createGraph() {
    const { id: board } = await ai('POST', '/boards', { name: 'Đồ thị' });
    const ids: Id[] = [];
    for (const title of ['One', 'Two', 'Three']) {
      ids.push((await ai('POST', '/concepts', { title, document: { markdown: title } })).id);
    }
    const [one, two, three] = ids as [Id, Id, Id];
    await connect(one, two);
    await connect(two, three);
    await ai('POST', `/boards/${board}/nodes`, { nodes: ids.map((conceptId) => ({ conceptId })) });
    return { board, one, two, three };
  }

  it.each([undefined, 1])(
    'puts a graph into the trash as one entry, though the user has arranged it (%s at once)',
    async (limit) => {
      const { board } = await createGraph();
      const nodes = (await column('board_nodes', 'id')) as Id[];
      const moved = nodes.map((id, index) => ({ id, x: index * 900, y: -40 }));
      await he((copy) => updateBoardNodes(copy, board, moved));
      const before = (await readTrash(env.DB, await workspace(), undefined)).total;
      expect(await undo('Work', limit)).toEqual([]);
      expect(await titles()).toEqual(['Kafka', 'Redis']);
      expect(await column('boards', 'name')).toEqual([]);

      const { entries, total } = await readTrash(env.DB, await workspace(), undefined);
      expect(total - before).toBe(1);
      expect(entries[0]!.deleted).toEqual({
        boards: 1,
        concepts: 3,
        relationships: 2,
        boardNodes: 3,
      });
      const { records } = JSON.parse(
        await readEntry(env.DB, program.workspaceId, entries[0]!.step),
      ) as { records: { table: string; value: { x: number } }[] };
      const places = records.filter(({ table }) => table === 'boardNodes');
      expect(places.map(({ value }) => value.x).toSorted((x, y) => x - y)).toEqual([0, 900, 1800]);
    },
  );
  const workspace = async () =>
    (await env.DB.prepare("SELECT * FROM workspaces WHERE status = 'current'").first<{
      id: string;
      revision: number;
    }>())!;

  function mentioning(textId: Id, conceptId: Id): RecordChange {
    const written = text(textId, 'Xem thêm');
    const blocks = JSON.parse((written.value as { blocks: string }).blocks) as object[];
    Object.assign(blocks[0]!, {
      content: [{ type: 'link', href: `/concepts/${conceptId}`, content: [] }],
    });
    Object.assign(written.value!, { blocks: JSON.stringify(blocks) });
    return written;
  }

  it('keeps exactly what the user needs of a graph, and says why', async () => {
    const { board, one, two, three } = await createGraph();
    const { id: four } = await ai('POST', '/concepts', { title: 'Four' });
    await he((copy) => {
      createRelationship(copy, { sourceId: 'cpt_a', targetId: one, typeId: 'rlt_related' });
      createQuestion(copy, { title: 'Tại sao?', conceptIds: [two] });
      addConceptToBoard(copy, board, 'cpt_b', { x: 0, y: 900 });
    });
    await program.store([mentioning('doc_a', three)]);

    expect(await undo()).toEqual([
      'boards: needed by boardNodes',
      'concepts: needed by concepts',
      'concepts: needed by questions',
      'concepts: needed by relationships',
    ]);
    expect(await titles()).toEqual(['Kafka', 'One', 'Redis', 'Three', 'Two']);
    expect(await column('concepts', 'id')).not.toContain(four);
    expect(await column('board_nodes', 'concept_id')).toEqual(['cpt_b']);
    expect(await column('relationships', 'target_id')).toEqual([one]);

    // When he does not need them any more, the rest goes as well.
    await he((copy) => deleteConcepts(copy, ['cpt_a']));
    expect(await undo()).toEqual(['boards: needed by boardNodes', 'concepts: needed by questions']);
    expect(await titles()).toEqual(['Redis', 'Two']);
  });

  it.each([undefined, 1])(
    'keeps what a text mentions that comes back with its concept (%s at once)',
    async (limit) => {
      const { id } = await ai('POST', '/concepts', { title: 'New' });
      await program.store([mentioning('doc_a', id)]);
      await ai('DELETE', '/concepts/cpt_a');
      expect(await undo('Work', limit)).toEqual(['concepts: needed by concepts']);
      expect(await titles()).toEqual(['Kafka', 'New', 'Redis']);
    },
  );

  it('takes back a large job in portions, and keeps what the user needs of it since the last one', async () => {
    const { one, two, three } = await createGraph();
    const portion = async () => takeBack(env.DB, await idOf('Work'), false, 'browser', 1);
    const count = async (table: string) => (await column(table, 'id')).length;

    expect((await portion()).left).toBeGreaterThan(5);
    expect(await count('relationships')).toBe(1);
    await he((copy) =>
      createRelationship(copy, { sourceId: 'cpt_a', targetId: one, typeId: 'rlt_related' }),
    );
    await portion();
    await he((copy) => createQuestion(copy, { title: 'Tại sao?', conceptIds: [two] }));
    await program.store([mentioning('doc_a', three)]);

    expect(await undo('Work', 1)).toEqual([
      'concepts: needed by concepts',
      'concepts: needed by questions',
      'concepts: needed by relationships',
    ]);
    expect(await titles()).toEqual(['Kafka', 'One', 'Redis', 'Three', 'Two']);
    expect(await column('relationships', 'target_id')).toEqual([one]);
    expect([await count('boards'), await count('board_nodes')]).toEqual([0, 0]);
    const { entries } = await readTrash(env.DB, await workspace(), undefined);
    expect(entries.map(({ deleted }) => deleted)).toEqual([
      { boards: 1, relationships: 2, boardNodes: 3 },
    ]);

    expect(await bringBack('Work', 1)).toEqual([]);
    expect(await count('relationships')).toBe(3);
    expect([await count('boards'), await count('board_nodes')]).toEqual([1, 3]);
    expect(await count('concepts')).toBe(5);
  });

  it('names the job that has changed or connected something since, and goes on when that is undone', async () => {
    await ai('PATCH', '/concepts/cpt_a', { title: 'B' }, 'First');
    const { id } = await ai('POST', '/concepts', { title: 'New' }, 'First');
    await ai('PATCH', '/concepts/cpt_a', { title: 'C' }, 'Second');
    await connect('cpt_b', id, 'Second');
    expect(await undo('First')).toEqual([
      'concepts: changed title (Second)',
      'concepts: needed by relationships (Second)',
    ]);
    expect(await titles()).toEqual(['C', 'New', 'Redis']);

    expect(await undo('Second')).toEqual([]);
    expect(await titles()).toEqual(['B', 'New', 'Redis']);
    expect(await undo('First')).toEqual([]);
    expect(await titles()).toEqual(['Kafka', 'Redis']);
  });

  describe('names another job only when all that stays certainly comes from it', () => {
    /** Writes over one of the blocks, as in a browser. */
    const rewrite = (id: string, block: number, words: string, job: string | null = null) =>
      change(job, (copy) => {
        const found = copy.get('documents', id)!;
        const blocks = JSON.parse(found.blocks) as { content: unknown }[];
        blocks[block]!.content = [{ type: 'text', text: words, styles: {} }];
        copy.put('documents', { ...found, blocks: JSON.stringify(blocks) });
      });
    const textFor = async (id: string) =>
      (await program.ask<{ documentId: string }>('GET', `/concepts/${id}`)).documentId;

    it('in a text', async () => {
      await write('doc_a', 'Một\n\nHai');
      await rewrite('doc_a', 1, 'Một, `sửa` 🙂', 'Other');
      expect(await undo()).toEqual(['documents: changed "Một, `sửa` 🙂" (Other)']);
      // The user has written somewhere else in it.
      await rewrite('doc_a', 0, 'Của tôi');
      expect(await undo()).toEqual(['documents: changed "Một, `sửa` 🙂"']);
    });

    it('in a text in which the other job has written last, but elsewhere', async () => {
      await write('doc_a', 'Một\n\nHai');
      await rewrite('doc_a', 1, 'Của tôi');
      await write('doc_a', 'Ba', 'Other');
      expect(await undo()).toEqual(['documents: changed "Của tôi"']);
    });

    it('in several fields', async () => {
      for (const id of ['cpt_a', 'cpt_b']) {
        await ai('PATCH', `/concepts/${id}`, { title: 'B', status: 'learning' });
        await ai('PATCH', `/concepts/${id}`, { title: `C ${id}` }, 'Other');
      }
      await he((copy) => updateConcepts(copy, ['cpt_b'], { status: 'new' }));
      await ai('PATCH', '/concepts/cpt_a', { status: 'solid' }, 'Other');
      await he((copy) => updateConcepts(copy, ['cpt_b'], { status: 'solid' }));
      expect(await undo()).toEqual([
        'concepts: changed title status',
        'concepts: changed title status (Other)',
      ]);
    });

    it('in something new with a text', async () => {
      const create = async (title: string, document?: object) =>
        (await ai('POST', '/concepts', { title, ...(document && { document }) })).id;
      const document = { markdown: 'Bắt đầu' };
      const [begun, continued, both] = [
        await create('Begun'),
        await create('Continued', document),
        await create('Both', document),
      ] as const;
      await write(begun, 'Tiếp', 'Other');
      await write(continued, 'Tiếp', 'Other');
      await ai('PATCH', `/concepts/${both}`, { title: 'Both 2' }, 'Other');
      await rewrite(await textFor(both), 0, 'Của tôi');
      expect(await undo()).toEqual([
        'concepts: changed documentId (Other)',
        'concepts: changed documentId (Other)',
        'concepts: changed title documentId',
      ]);
      await rewrite(await textFor(begun), 0, 'Của tôi');
      expect(await undo()).toEqual([
        'concepts: changed documentId',
        'concepts: changed documentId (Other)',
        'concepts: changed title documentId',
      ]);
    });

    it('in what the user has restored and deleted again, or given the value of an earlier job', async () => {
      await ai('PATCH', '/concepts/cpt_b', { title: 'Earlier' }, 'Earlier');
      await he((copy) => updateConcepts(copy, ['cpt_b'], { title: 'Redis' }));
      for (const id of ['cpt_a', 'cpt_b']) await ai('PATCH', `/concepts/${id}`, { title: 'B' });
      await he((copy) => updateConcepts(copy, ['cpt_b'], { title: 'Earlier' }));
      const value = await he((copy) => copy.get('concepts', 'cpt_a')!);
      await ai('DELETE', '/concepts/cpt_a', undefined, 'Other');
      await program.store([{ table: 'concepts', id: 'cpt_a', value }]);
      await program.store([removal('concepts', 'cpt_a', 'step')]);
      expect(await undo()).toEqual(['concepts: changed title', 'concepts: deleted']);
    });
  });

  it('keeps what the user has changed between two changes of the same job, and goes behind it', async () => {
    await ai('PATCH', '/concepts/cpt_a', { title: 'AI 1', status: 'learning' });
    await he((copy) => updateConcepts(copy, ['cpt_a'], { title: 'Của tôi' }));
    await ai('PATCH', '/concepts/cpt_a', { title: 'AI 2' });
    expect(await undo()).toEqual(['concepts: changed title']);
    expect(await titles()).toEqual(['Của tôi', 'Redis']);
    expect(await column('concepts', 'status')).toEqual(['new', 'new']);
  });

  it('gives back a drawing as a whole, without the picture of what is gone', async () => {
    await program.store([
      ...withPicture('drw_1', '{"elements":["mine"]}'),
      text('doc_a', 'Vẽ', ['drw_1']),
    ]);
    await change('Draw', put(drawing('drw_1', '{"elements":["ai"]}')));
    await program.store([...withPicture('drw_1', '{"elements":["ai"]}')]);
    expect(await undo('Draw')).toEqual([]);
    expect(await all('SELECT content, preview FROM drawings')).toEqual([
      { content: '{"elements":["mine"]}', preview: null },
    ]);

    await change('Again', put(drawing('drw_1', '{"elements":["ai"]}')));
    await program.store([...withPicture('drw_1', '{"elements":["ai","mine"]}')]);
    expect(await undo('Again')).toEqual(['drawings: changed']);
    expect(await column('attachments', 'id')).toEqual(['att_drw_1']);
    expect(await column('drawings', 'content')).toEqual(['{"elements":["ai","mine"]}']);
  });

  it('says that an earlier version of a text is missing, and does not guess', async () => {
    await write('cpt_a', 'From the AI');
    const written = await textOf('doc_a');
    await env.DB.prepare('DELETE FROM content_versions').run();
    expect(await undo()).toEqual(['documents: missing']);
    expect(await textOf('doc_a')).toBe(written);
  });

  it('gives back a deleted concept without its text, when that was deleted for good', async () => {
    await ai('DELETE', '/concepts/cpt_a');
    await env.DB.batch(
      ['documents', 'content_versions'].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
    );
    expect(await undo()).toEqual(['concepts: missing']);
    expect(await titles()).toEqual(['Redis']);
  });

  it('is done once, however many ask for it, and while others save', async () => {
    await createGraph();
    await write('cpt_a', 'From the AI');
    const job = await idOf('Work');
    const [, , other] = await Promise.all([
      undo(),
      undo(),
      program.ask<{ title: string }>('PATCH', '/concepts/cpt_b', { title: 'Valkey' }),
      takeBack(env.DB, job, false, 'key: Claude'),
    ]);
    expect(other.title).toBe('Valkey');
    expect(await titles()).toEqual(['Kafka', 'Valkey']);
    expect(await textOf('doc_a')).toBe('Chữ của tôi 🙂');
    expect((await readTrash(env.DB, await workspace(), undefined)).total).toBe(1);
    expect(await undo()).toEqual([]);
    expect(await bringBack()).toEqual([]);
    expect(await titles()).toEqual(['Kafka', 'One', 'Three', 'Two', 'Valkey']);
  });

  it('brings back what was undone, but not over what the user has written since', async () => {
    await ai('PATCH', '/concepts/cpt_a', { title: 'AI', status: 'learning' });
    await write('cpt_a', 'From the AI');
    await undo();
    await he((copy) => updateConcepts(copy, ['cpt_a'], { title: 'Của tôi' }));
    await program.store([text('doc_a', 'Mới viết')]);
    expect(await bringBack()).toEqual(['concepts: changed title']);
    expect(await titles()).toEqual(['Của tôi', 'Redis']);
    expect(await column('concepts', 'status')).toEqual(['learning', 'new']);
    expect(await textOf('doc_a')).toBe('Mới viết\nFrom the AI');
  });

  it('puts back into the trash what has returned with its text, unless somebody has worked in that since', async () => {
    await program.store(
      ['drawn', 'written'].flatMap((id) => [
        drawing(`drw_${id}`, '{"elements":[1]}'),
        text(`doc_${id}`, id, [`drw_${id}`]),
        concept(`cpt_${id}`, { title: id, documentId: `doc_${id}` }),
      ]),
    );
    for (const id of ['cpt_a', 'cpt_b', 'cpt_drawn', 'cpt_written'])
      await ai('DELETE', `/concepts/${id}`);
    expect(await undo()).toEqual([]);
    expect(await titles()).toEqual(['Kafka', 'Redis', 'drawn', 'written']);
    await program.store([
      drawing('drw_drawn', '{"elements":[2]}'),
      text('doc_written', 'Của tôi', ['drw_written']),
    ]);
    expect(await bringBack()).toEqual([
      'concepts: changed documentId',
      'concepts: changed documentId',
    ]);
    expect(await titles()).toEqual(['drawn', 'written']);
    expect(await textOf('doc_a')).toBe('Chữ của tôi 🙂');
  });

  it('knows in every portion what has returned with its text, and what somebody has worked on', async () => {
    const names = Array.from({ length: 12 }, (_, index) => `n${index}`);
    await program.store(
      names.flatMap((name) => [
        drawing(`drw_${name}`, '{"elements":[1]}'),
        text(`doc_${name}`, `Chữ ${name} 🙂`, [`drw_${name}`]),
        concept(`cpt_${name}`, { title: name, documentId: `doc_${name}` }),
      ]),
    );
    for (const name of names) await ai('DELETE', `/concepts/cpt_${name}`);
    const created = await ai('POST', '/concepts', { title: 'New' });
    await write(created.id, 'From the AI');
    expect(await undo('Work', 1)).toEqual([]);
    expect(await titles()).toEqual(['Kafka', 'Redis', ...names].toSorted());
    await program.store([
      text('doc_n3', 'Viết tiếp', ['drw_n3']),
      drawing('drw_n7', '{"elements":[2]}'),
    ]);
    expect(await bringBack('Work', 1)).toEqual([
      'concepts: changed documentId',
      'concepts: changed documentId',
    ]);
    expect(await titles()).toEqual(['Kafka', 'New', 'Redis', 'n3', 'n7']);
    expect(await textOf('doc_n3')).toBe('Viết tiếp');
  });

  it('completes in portions what the user has worked on in between', async () => {
    const work = (patch: Parameters<typeof updateTopic>[2]) => (copy: WorkingCopy) =>
      updateTopic(copy, 'top_a', patch);
    await he(put(topic('top_a')));
    await change('Work', work({ fundamentalConceptIds: ['cpt_a'] }));
    await he(work({ fundamentalConceptIds: ['cpt_a', 'cpt_b'] }));
    await change('Work', (copy) => deleteConcepts(copy, ['cpt_a', 'cpt_b']));
    await he(work({ name: 'Bộ nhớ đệm 🧠' }));
    await change('Work', (copy) => deleteTopic(copy, 'top_a'));
    expect(await undo('Work', 1)).toEqual([]);
    expect(await column('topics', 'name')).toEqual(['Bộ nhớ đệm 🧠']);
    expect(await column('topic_fundamentals', 'concept_id')).toEqual(['cpt_b']);
  });

  it('does not take what it has taken back itself for work of somebody else', async () => {
    const elements = [{ id: 'one', kind: 'box', words: 'Của tôi' }];
    const { id } = await ai('POST', '/drawings', { into: 'cpt_a', elements }, 'Earlier');
    await program.store([removal('concepts', 'cpt_a', 'step')]);
    await ai('POST', '/trash/step/restore');
    await write('cpt_a', 'From the AI');
    await ai('PATCH', `/drawings/${id}`, { elements: [{ id: 'two', kind: 'box', words: 'AI' }] });
    // A browser shows it, and saves it once more without a change.
    const [content] = await column('drawings', 'content');
    await program.store([drawing(id, content as string)]);
    expect(await undo('Work', 1)).toEqual([]);
    expect(await titles()).toEqual(['Redis']);
    expect(await textOf('doc_a')).toBe('Chữ của tôi 🙂');
    expect(await column('drawings', 'plain_text')).toEqual(['Của tôi']);
  });

  it('takes back what it has done to something after putting it back itself', async () => {
    await ai('DELETE', '/concepts/cpt_a');
    const { entries } = await readTrash(env.DB, await workspace(), undefined);
    await ai('POST', `/trash/${entries[0]!.step}/restore`);
    await ai('PATCH', '/concepts/cpt_a', { title: 'Kafka 4' });
    await write('cpt_a', 'From the AI');
    expect(await undo()).toEqual([]);
    expect(await titles()).toEqual(['Kafka', 'Redis']);
    expect(await textOf('doc_a')).toBe('Chữ của tôi 🙂');
  });

  it('is only held by what somebody has written after it has come back', async () => {
    await program.store([removal('concepts', 'cpt_b', 'step')]);
    await ai('POST', '/concepts', { title: 'New' });
    await he(put(mentioning('doc_a', 'cpt_b')));
    await ai('POST', '/trash/step/restore');
    expect(await undo()).toEqual([]);
    expect(await titles()).toEqual(['Kafka']);
  });

  it('keeps a setting that the user has chosen since', async () => {
    const choose = (theme: string, job = 'Work') =>
      ai('POST', '/settings', { settings: { 'preferences.theme': theme } }, job);
    await choose('dark');
    await choose('light', 'Other');
    expect(await undo()).toEqual(['settings preferences.theme: changed (Other)']);
    expect(await undo('Other')).toEqual([]);
    expect(await column('settings', 'value')).toEqual(['"dark"']);
    expect(await undo()).toEqual([]);
    expect(await column('settings', 'value')).toEqual(['null']);
  });

  it('takes back practice, and keeps what the user has practiced since', async () => {
    const id = await he((copy) => createQuestion(copy, { title: 'Vì sao?' }).id);
    // Two reviews of the same millisecond would have no order.
    const later = () => new Promise((resolve) => setTimeout(resolve, 2));
    const first = await he((copy) => recordReview(copy, id, 2)!);
    await later();
    await change('Work', (copy) => {
      removeReview(copy, first);
      recordReview(copy, id, 5);
    });
    await later();
    await he((copy) => recordReview(copy, id, 3));
    expect(await undo()).toEqual([]);
    expect(await all('SELECT confidence, review_count AS count FROM questions')).toEqual([
      { confidence: 3, count: 2 },
    ]);
    expect(await column('question_reviews', 'confidence')).toEqual([2, 3]);
  });

  it('leaves what somebody has deleted since, and names who has', async () => {
    await ai('PATCH', '/concepts/cpt_a', { title: 'AI' });
    await ai('PATCH', '/concepts/cpt_b', { title: 'AI' });
    await program.store([removal('concepts', 'cpt_b', 'step')]);
    await ai('DELETE', '/concepts/cpt_a', undefined, 'Other');
    expect(await undo()).toEqual(['concepts: deleted', 'concepts: deleted (Other)']);
    expect(await undo('Other')).toEqual([]);
    expect(await undo()).toEqual(['concepts: deleted']);
    expect(await titles()).toEqual(['Kafka']);
  });
});
