import { beforeEach, describe, expect, it } from 'vitest';
import type { RecordChange } from '@/contract';
import type { DocBlock } from '@/domain';
import { startWriter, type Writer } from '../../testing/ai-writer';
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

  it('when it is a drawing, or the block of a question', async () => {
    await program.store([drawing('drw_1')]);
    const markdown = '![](drawing:drw_1)';
    expect((await edit([{ action: 'add_at_end', markdown }])).error).toContain('only the user');
    const blocks = JSON.stringify([{ type: 'question', props: { href: `/concepts/${id}` } }]);
    expect((await edit([{ action: 'add_at_end', blocks }])).error).toContain('only the user');
    expect(await ai.steps()).toBe(0);
  });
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
