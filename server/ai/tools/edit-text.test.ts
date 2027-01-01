import { beforeEach, describe, expect, it } from 'vitest';
import type { RecordChange } from '@/contract';
import { STARTING_RECORDS, type DocBlock } from '@/domain';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { signedInClient } from '../../testing/client';
import { startProgram, type Program } from '../../testing/program';
import { drawing } from '../../testing/records';

interface Edited {
  id: string;
  version: string;
  title: string;
  url: string;
  written: { count: number; blocks: { id: string; type: string }[] };
  removed: { count: number };
}
interface Part {
  id: string;
  markdown: string;
}

const storedText = (documentId: string, blocks: DocBlock[]): RecordChange => ({
  table: 'documents',
  id: documentId,
  value: {
    id: documentId,
    format: 'blocks',
    formatVersion: 1,
    blocks: JSON.stringify(blocks),
    plainText: '',
    createdAt: '2026-01-02T03:04:05.678Z',
    updatedAt: '2026-01-02T03:04:05.678Z',
  },
});

const CODE = '```java\nvar a = "ổ khoá";\n```';

let program: Program;
let ai: Writer;
let id: string;
beforeEach(async () => {
  program = await startProgram();
  ai = await startWriter();
  id = await program.create('/concepts', {
    title: 'Rebalancing',
    document: { markdown: '# Ý chính\n\nFirst\n\n- One\n- Two\n\nLast' },
  });
});

const edit = (changes: object[], more: object = {}) =>
  ai.use<Edited>('edit_text', { id, changes, ...more });
const read = () =>
  program.ask<{ version: string; parts: Part[] }>('GET', `/documents/${id}?format=parts`);
const texts = async () => (await read()).parts.map(({ markdown }) => markdown);
const blockOf = async (markdown: string) =>
  (await read()).parts.find((part) => part.markdown === markdown)!.id;

it('makes several changes in one step, each after the one before', async () => {
  const { version } = await read();
  const answer = await edit(
    [
      { action: 'replace', blockId: await blockOf('First'), markdown: 'Better 🎉' },
      { action: 'add_after', blockId: await blockOf('First'), markdown: CODE },
      { action: 'remove', blockId: await blockOf('- One') },
      { action: 'add_at_start', markdown: 'Start' },
      { action: 'add_at_end', markdown: 'End' },
    ],
    { version },
  );
  expect(answer).toMatchObject({
    title: 'Rebalancing',
    url: `http://localhost/tech/concepts/${id}`,
    written: { count: 4 },
    removed: { count: 1 },
  });
  expect(await texts()).toEqual(['Start', '# Ý chính', 'Better 🎉', CODE, '- Two', 'Last', 'End']);
  expect(await ai.steps()).toBe(1);
  expect(answer.version).toBe((await read()).version);
});

it('writes the first text of what has none', async () => {
  const question = await program.create('/concepts', { title: 'Why?', type: 'question' });
  const answer = await ai.use<Edited>('edit_text', {
    id: question,
    changes: [{ action: 'add_at_end', markdown: 'Because.' }],
  });
  expect(answer.url).toBe(`http://localhost/tech/concepts/${question}`);
  expect(await program.ask('GET', `/documents/${question}?format=markdown`)).toMatchObject({
    markdown: 'Because.\n',
  });
});

describe('what the user has written is protected', () => {
  it('against changes that are based on an old text', async () => {
    const { version } = await read();
    await program.ask('POST', `/documents/${id}/blocks`, { markdown: 'Written meanwhile' });
    const before = await texts();
    const late = await edit([{ action: 'replace_everything', markdown: 'All new' }], { version });
    expect(late.error).toContain('changed');
    const blind = await edit([{ action: 'replace_everything', markdown: 'All new' }]);
    expect(blind.error).toMatch(/version/);
    expect(await texts()).toEqual(before);

    const { version: seen } = await read();
    const whole = await edit([{ action: 'replace_everything', markdown: 'All new' }], {
      version: seen,
    });
    expect(whole.error).toBeUndefined();
    expect(await texts()).toEqual(['All new']);
  });

  it('against losing what Markdown cannot express', async () => {
    const colored: DocBlock = {
      id: 'colored',
      type: 'paragraph',
      props: { textColor: 'red' },
      content: [{ type: 'text', text: 'Never forget', styles: {} }],
      children: [],
    };
    const { id: documentId } = await program.ask<{ id: string }>('GET', `/documents/${id}`);
    await program.store([storedText(documentId, [colored])]);
    const { version } = await read();
    const replaced = { action: 'replace', blockId: 'colored', markdown: 'Remember' };
    expect((await edit([replaced], { version })).error).toContain('discardFormatting');
    const wanted = await edit([{ ...replaced, discardFormatting: true }], { version });
    expect(wanted.error).toBeUndefined();
    expect(await texts()).toEqual(['Remember']);
  });

  it('when it is a drawing: it only goes when it is named, and the job brings it back', async () => {
    const { id: documentId } = await program.ask<{ id: string }>('GET', `/documents/${id}`);
    const DRAWING = '![](drawing:drw_1)';
    const fold = { id: 'fold', type: 'toggleListItem', props: {}, content: [] };
    const block = { id: 'd', type: 'drawing', props: { drawingId: 'drw_1' }, children: [] };
    await program.store([
      drawing('drw_1'),
      storedText(documentId, [{ ...fold, children: [block] }]),
    ]);
    const { version } = await read();
    for (const change of [
      { action: 'replace_everything', markdown: 'All new' },
      { action: 'replace_everything', blocks: '[]' },
      { action: 'remove', blockId: 'fold' },
    ]) {
      const { error } = await edit([change], { version });
      expect(error).toContain('the drawing "drw_1" would disappear');
    }
    // It can move, also in two steps of one call.
    const moved = await edit(
      [
        { action: 'remove', blockId: 'd' },
        { action: 'add_at_end', markdown: DRAWING },
      ],
      { version },
    );
    expect((await texts()).at(-1)).toBe(DRAWING);

    const { version: now } = await read();
    const blockId = await blockOf(DRAWING);
    const gone = { job: 'Away', changes: [{ action: 'remove', blockId }], id, version: now };
    const { job } = await ai.use('edit_text', gone);
    expect(await texts()).not.toContain(DRAWING);
    await ai.use('undo_ai_job', { job });
    expect(await texts()).toContain(DRAWING);
    await ai.use('undo_ai_job', { job: moved.job });
    expect((await read()).parts).toMatchObject([{ id: 'fold' }, { id: 'd', markdown: DRAWING }]);
  });
});

it('shows no drawing that does not exist, or that is on a page already', async () => {
  const other = await program.create('/concepts', { title: 'Other' });
  await program.store([drawing('drw_1'), drawing('drw_2')]);
  const put = (of: string, drawingId: string, action = 'add_at_end') =>
    ai.use('edit_text', {
      id: of,
      changes: [{ action, markdown: `![](drawing:${drawingId})` }],
    });
  expect((await put(id, 'drw_new')).error).toContain('```mermaid block');
  expect((await put(other, 'drw_1')).error).toBeUndefined();
  for (const page of [id, other]) {
    expect((await put(page, 'drw_1', 'add_at_start')).error).toContain('only on one');
  }
  const empty = JSON.stringify([{ type: 'drawing', props: {} }]);
  expect((await edit([{ action: 'add_at_end', blocks: empty }])).error).toContain('Nobody but');
});

it('puts a question on a page with the line that belongs to it, and takes both back', async () => {
  const question = await program.create('/concepts', { title: 'Vì sao? 🤔', type: 'question' });
  await program.store([
    {
      table: 'relationshipTypes',
      id: 'rlt_asks-about',
      value: STARTING_RECORDS.tech.relationshipTypes.find((kind) => kind.id === 'rlt_asks-about')!,
    },
  ]);
  const ask = (of: string) => edit([{ action: 'add_at_end', question: of }]);
  const lines = async () =>
    (
      await program.ask<{ lines: { reads: string }[] }>('GET', `/concepts/${id}?include=lines`)
    ).lines.map(({ reads }) => reads);
  const { written, job } = await ask(`http://localhost/tech/concepts/${question}`);
  expect(written.blocks).toEqual([{ id: expect.any(String), type: 'question' }]);
  expect(await lines()).toEqual(['Vì sao? 🤔 asks about Rebalancing']);
  const { blocks } = await program.ask<{ blocks: DocBlock[] }>(
    'GET',
    `/documents/${id}?format=blocks`,
  );
  expect(blocks.at(-1)?.props).toEqual({ href: `/concepts/${question}` });

  await ai.use('undo_ai_job', { job });
  expect(await lines()).toEqual([]);
  expect((await read()).parts.map(({ id: blockId }) => blockId)).not.toContain(
    written.blocks[0]!.id,
  );

  expect((await ask('cpt_no')).error).toContain('First make a concept of the type "question"');
  expect((await ask(id)).error).toContain('about itself');
  const life = await program.startLife();
  const inLife = { workspace: 'life', id: await life.create('/concepts', { title: 'Thuế' }) };
  const there = await ai.use('edit_text', {
    ...inLife,
    changes: [{ action: 'add_at_end', question: inLife.id }],
  });
  expect(there.error).toContain('Questions belong in Tech');
});

it('says which change is wrong, and makes none of them', async () => {
  const { version } = await read();
  const before = await texts();
  const right = { action: 'add_at_end', markdown: 'x' };
  const wrong: [object, string][] = [
    [{ action: 'remove', blockId: 'nowhere' }, 'changes.1'],
    [{ action: 'replace', markdown: 'x' }, 'changes.1.blockId: is needed'],
    [{ action: 'add_at_end' }, 'changes.1'],
    [{ action: 'add_at_end', blocks: '[{' }, 'changes.1.blocks: is not valid JSON'],
    [{ action: 'add_at_end', markdown: 'x', blocks: '[]' }, 'changes.1'],
    [{ action: 'add_at_end', markdown: '![x](attachment:att_no)' }, 'att_no'],
  ];
  for (const [change, message] of wrong) {
    expect((await edit([right, change], { version })).error).toContain(message);
  }
  expect(await texts()).toEqual(before);
});

it('takes blocks for what Markdown cannot express', async () => {
  const block = {
    type: 'paragraph',
    props: { textColor: 'red' },
    content: [{ type: 'text', text: 'Đỏ', styles: { underline: true } }],
  };
  const answer = await edit([{ action: 'add_at_end', blocks: JSON.stringify([block]) }]);
  expect(answer.error).toBeUndefined();
  const { blocks } = await program.ask<{ blocks: DocBlock[] }>(
    'GET',
    `/documents/${id}?format=blocks`,
  );
  expect(blocks.at(-1)).toMatchObject(block);
});

describe('blocks that are sent back', () => {
  const words = (of: string) => [{ type: 'text' as const, text: of, styles: {} }];
  const block = (blockId: string, type: string, more: Partial<DocBlock> = {}): DocBlock => ({
    id: blockId,
    type,
    props: {},
    content: words(blockId),
    children: [],
    ...more,
  });
  const point = block('point', 'bulletListItem', {
    props: { textColor: 'red' },
    children: [
      block('inner', 'paragraph', { children: [block('deep', 'paragraph')] }),
      block('mã', 'codeBlock', { props: { language: 'java' } }),
    ],
  });
  let version: string;
  beforeEach(async () => {
    const { id: documentId } = await program.ask<{ id: string }>('GET', `/documents/${id}`);
    await program.store([storedText(documentId, [block('title', 'heading'), point])]);
    ({ version } = await read());
  });
  const stored = async () =>
    (await program.ask<{ blocks: DocBlock[] }>('GET', `/documents/${id}?format=blocks`)).blocks;
  const replaceEverything = (...blocks: object[]) =>
    edit([{ action: 'replace_everything', blocks: JSON.stringify(blocks) }], { version });

  it('keep what was left out: colors, and what is nested', async () => {
    const answer = await replaceEverything(
      { id: 'title', type: 'heading' },
      { id: 'point', type: 'bulletListItem', content: words('Mới 🎉') },
    );
    expect(answer).toMatchObject({
      written: { count: 1, blocks: [{ id: 'point' }] },
      removed: { count: 0 },
    });
    const [title, changed] = await stored();
    expect(title).toMatchObject({ content: words('title') });
    expect(changed).toMatchObject({ ...point, content: words('Mới 🎉') });

    const blocks = JSON.stringify([{ type: 'heading', props: { level: 2 } }]);
    const next = await edit([{ action: 'replace', blockId: 'point', blocks }], {
      version: answer.version,
    });
    expect(next).toMatchObject({ written: { count: 1 }, removed: { count: 0 } });
    expect((await stored())[1]).toMatchObject({
      id: 'point',
      type: 'heading',
      props: { level: 2, textColor: 'red' },
      content: words('Mới 🎉'),
      children: point.children,
    });
  });

  it('lose what is said to go, and what was moved stays there', async () => {
    const answer = await replaceEverything(
      { id: 'deep', type: 'paragraph' },
      {
        id: 'point',
        type: 'bulletListItem',
        props: { textColor: 'default' },
        children: [{ id: 'mã', type: 'codeBlock' }],
      },
    );
    expect(answer.removed).toMatchObject({
      count: 2,
      blocks: [
        { id: 'title', type: 'heading' },
        { id: 'inner', type: 'paragraph' },
      ],
    });
    expect(await stored()).toMatchObject([
      { id: 'deep', content: words('deep') },
      {
        id: 'point',
        props: { textColor: 'default' },
        children: [{ id: 'mã', props: { language: 'java' }, content: words('mã') }],
      },
    ]);
  });

  it('are all counted when they are removed', async () => {
    const answer = await edit([{ action: 'remove', blockId: 'point' }], { version });
    expect(answer).toMatchObject({ written: { count: 0 }, removed: { count: 4 } });
  });
});

it('says when others can read the page, which only the user decides', async () => {
  const add = (markdown: string) =>
    ai.use<Edited & { isPublic?: string }>('edit_text', {
      id,
      changes: [{ action: 'add_at_end', markdown }],
    });
  expect((await add('Riêng')).isPublic).toBeUndefined();
  await (await signedInClient()).ask('PUT', `/sharing/${id}`);
  expect((await add('Công khai 🌏')).isPublic).toContain('everybody who has its link');
});

it('writes a diagram in Mermaid, reads it in the same form, and changes it', async () => {
  const diagram = '```mermaid Đổi khoá\nsequenceDiagram\n    A->>B: BEGIN; x\n```';
  const { written } = await edit([{ action: 'add_at_end', markdown: diagram }]);
  expect(written.blocks).toEqual([{ id: expect.any(String), type: 'mermaid' }]);
  const blockId = written.blocks[0]!.id;
  expect((await texts()).at(-1)).toBe(diagram);

  const changed = diagram.replace('x', 'y');
  const { version } = await read();
  const { removed } = await edit([{ action: 'replace', blockId, markdown: changed }], { version });
  expect(removed.count).toBe(0);
  const { blocks } = await program.ask<{ blocks: DocBlock[] }>(
    'GET',
    `/documents/${id}?format=blocks`,
  );
  expect(blocks.at(-1)).toMatchObject({
    id: blockId,
    type: 'mermaid',
    props: { code: 'sequenceDiagram\n    A->>B: BEGIN; y', name: 'Đổi khoá' },
  });
});
