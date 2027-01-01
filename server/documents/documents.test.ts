import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DocBlock } from '@/domain';
import { readVersion, readVersions } from '../history/records';
import { startProgram, type Program } from '../testing/program';
import type { DocumentAnswer, DocumentChange } from './schema';

const T = '2026-01-02T03:04:05.678Z';

const paragraph = (id: string, text: string, more: Partial<DocBlock> = {}): DocBlock => ({
  id,
  type: 'paragraph',
  props: {},
  content: [{ type: 'text', text, styles: {} }],
  children: [],
  ...more,
});
/** Something that only a newer version of the app knows. */
const UNKNOWN = {
  ...paragraph('from-the-future', 'x'),
  type: 'mindMap',
  props: { layout: 'radial' },
  content: { nodes: [1, 2] },
} as unknown as DocBlock;
const COLORED = paragraph('colored', 'Never forget the lock', { props: { textColor: 'red' } });
const NESTED = paragraph('list', 'Outer', {
  type: 'bulletListItem',
  children: [paragraph('inner', 'Inner', { type: 'bulletListItem' })],
});
/** The empty line that the editor keeps for writing on. */
const LAST_LINE = paragraph('last', '', { content: [] });
const WRITTEN_BY_USER = [paragraph('first', 'First'), UNKNOWN, COLORED, NESTED, LAST_LINE];

let program: Program;
let id: string;
beforeEach(async () => {
  program = await startProgram();
  id = await program.create('/concepts', { title: 'Cache-aside' });
});

const store = (blocks: DocBlock[], documentId = `doc_${id}`) =>
  program.store([
    {
      table: 'documents',
      id: documentId,
      value: {
        id: documentId,
        format: 'blocks',
        formatVersion: 1,
        blocks: JSON.stringify(blocks),
        plainText: '',
        createdAt: T,
        updatedAt: T,
      },
    },
  ]);
const read = (format: string, of = id) =>
  program.ask<DocumentAnswer>('GET', `/documents/${of}?format=${format}`);
const blocks = async () => (await read('blocks')).blocks as unknown as DocBlock[];
const texts = async () => (await read('parts')).parts!.map(({ markdown }) => markdown);
const change = (
  method: string,
  path: string,
  content?: unknown,
  headers?: Record<string, string>,
) => program.ask<DocumentChange>(method, `/documents/${id}${path}`, content, headers);
const withVersion = async () => ({ 'If-Match': `"${(await read('text')).version}"` });

describe('the first text', () => {
  it('can be written with the concept', async () => {
    const created = await program.create('/concepts', {
      title: 'Redis',
      document: { markdown: '# Idea\n\nKeeps *everything* in memory.' },
    });
    expect(await read('markdown', created)).toMatchObject({
      owner: { type: 'concept', id: created, title: 'Redis' },
      markdown: '# Idea\n\nKeeps *everything* in memory.\n',
      isComplete: true,
    });
  });

  it('can be added later', async () => {
    const owner = await program.create('/concepts', { title: 'Without text' });
    expect((await read('markdown', owner)).error?.message).toMatch(/is empty. POST/);
    const written = await program.ask<DocumentChange>('POST', `/documents/${owner}/blocks`, {
      markdown: 'Something',
    });
    expect(await read('text', owner)).toMatchObject({ id: written.id, text: 'Something' });
    expect(await read('text', written.id)).toMatchObject({ owner: { type: 'concept', id: owner } });
  });

  it('needs somebody it belongs to', async () => {
    const answer = await program.ask('POST', '/documents/cpt_nobody/blocks', { markdown: 'x' });
    expect(answer.error?.code).toBe('not_found');
  });
});

describe('changing a part', () => {
  beforeEach(async () => {
    await program.ask('POST', `/documents/${id}/blocks`, { markdown: 'x' });
    await store(WRITTEN_BY_USER);
  });

  it('adds text at the end, but before the empty line of the editor', async () => {
    const { written } = await change('POST', '/blocks', { markdown: 'One\n\nTwo' });
    const now = await blocks();
    expect(now.map((block) => block.id)).toEqual([
      ...WRITTEN_BY_USER.slice(0, -1).map((block) => block.id),
      ...written.map((block) => block.id),
      'last',
    ]);
    expect(now.filter((block) => !written.some((part) => part.id === block.id))).toEqual(
      WRITTEN_BY_USER,
    );
  });

  it('adds text at the beginning, after a block, and below another one', async () => {
    await change('POST', '/blocks', { markdown: 'Start', after: null });
    await change('POST', '/blocks', { markdown: 'After the first', after: 'first' });
    await change('POST', '/blocks', { markdown: '- Second inner', after: 'inner' });
    expect(await read('parts')).toMatchObject({
      parts: [
        { markdown: 'Start', depth: 0 },
        { markdown: 'First', depth: 0 },
        { markdown: 'After the first', depth: 0 },
        { type: 'mindMap' },
        { id: 'colored' },
        { markdown: '- Outer', depth: 0 },
        { markdown: '- Inner', depth: 1 },
        { markdown: '- Second inner', depth: 1 },
        { id: 'last' },
      ],
    });
  });

  it('replaces one block, which keeps its id and what is nested below', async () => {
    const answer = await change('PUT', '/blocks/list', { markdown: '- Better' });
    expect(answer.removed).toEqual([NESTED]);
    const now = await blocks();
    expect(now[3]).toMatchObject({
      id: 'list',
      type: 'bulletListItem',
      content: [{ text: 'Better' }],
      children: NESTED.children,
    });
    expect(now.toSpliced(3, 1)).toEqual(WRITTEN_BY_USER.toSpliced(3, 1));
  });

  it('deletes one block', async () => {
    const answer = await change('DELETE', '/blocks/inner');
    expect(answer.removed).toEqual(NESTED.children);
    expect(await blocks()).toEqual(WRITTEN_BY_USER.with(3, { ...NESTED, children: [] }));
  });

  it('can be taken back with what the answer says', async () => {
    const { removed } = await change('PUT', '/blocks/colored', {
      markdown: 'Something else',
      discardFormatting: true,
    });
    await change('PUT', '/blocks/colored', { blocks: removed });
    expect(await blocks()).toEqual(WRITTEN_BY_USER);
  });

  it('says so when there is no such block', async () => {
    for (const [method, path, content] of [
      ['POST', '/blocks', { markdown: 'x', after: 'nope' }],
      ['PUT', '/blocks/nope', { markdown: 'x' }],
      ['DELETE', '/blocks/nope', undefined],
    ] as const) {
      const answer = await change(method, path, content);
      expect.soft(answer.error?.message, method).toMatch(/There is no block "nope"/);
    }
    expect(await blocks()).toEqual(WRITTEN_BY_USER);
  });

  it('works for two programs at once', async () => {
    const answers = await Promise.all(
      ['One', 'Two', 'Three'].map((markdown) => change('POST', '/blocks', { markdown })),
    );
    const ids = answers.flatMap(({ written }) => written.map((block) => block.id));
    expect(new Set(ids).size).toBe(3);
    expect(await texts()).toEqual(expect.arrayContaining(['First', 'One', 'Two', 'Three']));
  });
});

describe('formatting that Markdown cannot express', () => {
  beforeEach(async () => {
    await program.ask('POST', `/documents/${id}/blocks`, { markdown: 'x' });
    await store(WRITTEN_BY_USER);
  });

  it('is announced when reading', async () => {
    expect((await read('markdown')).isComplete).toBe(false);
    const { parts } = await read('parts');
    expect(parts!.filter((part) => !part.isComplete).map((part) => part.id)).toEqual([
      'from-the-future',
      'colored',
    ]);
  });

  it.each(['colored', 'from-the-future'])('is not replaced by accident: %s', async (blockId) => {
    const answer = await change('PUT', `/blocks/${blockId}`, { markdown: 'New' });
    expect(answer.error).toMatchObject({
      code: 'loses_formatting',
      details: { blockIds: [blockId] },
    });
    expect(await blocks()).toEqual(WRITTEN_BY_USER);
  });

  it('survives when the Markdown of a whole text is written back with a correction', async () => {
    await store([paragraph('first', 'Frist'), COLORED, NESTED]);
    const { markdown } = await read('markdown');
    const answer = await change(
      'PUT',
      '',
      { markdown: markdown!.replace('Frist', 'First') },
      await withVersion(),
    );
    expect(answer.error).toBeUndefined();
    expect((await blocks()).slice(1)).toEqual([COLORED, NESTED]);
    expect(await texts()).toEqual(['First', 'Never forget the lock', '- Outer', '- Inner']);
  });

  it('is only lost when the caller says so', async () => {
    const refused = await change('PUT', '', { markdown: 'All new' }, await withVersion());
    expect(refused.error?.code).toBe('loses_formatting');
    expect(await blocks()).toEqual(WRITTEN_BY_USER);

    const discarding = { markdown: 'All new', discardFormatting: true };
    const { removed } = await change('PUT', '', discarding, await withVersion());
    expect(removed).toEqual(WRITTEN_BY_USER);
    expect(await texts()).toEqual(['All new']);
  });

  it('stays when the original is sent back', async () => {
    const { version } = await read('text');
    const back = await change('PUT', '', { blocks: await blocks() }, await withVersion());
    expect(back).toMatchObject({ version, written: [], removed: [] });
    expect(await blocks()).toEqual(WRITTEN_BY_USER);
  });
});

describe('replacing a whole text', () => {
  beforeEach(async () => {
    await change('POST', '/blocks', { markdown: 'Written by somebody' });
  });

  it('needs the version that was read', async () => {
    expect((await change('PUT', '', { markdown: 'New' })).error?.code).toBe('version_required');
    const seen = await withVersion();
    await change('POST', '/blocks', { markdown: 'Written meanwhile' });
    expect((await change('PUT', '', { markdown: 'New' }, seen)).error?.code).toBe(
      'changed_meanwhile',
    );
    expect(await texts()).toEqual(['Written by somebody', 'Written meanwhile']);
  });

  it('keeps the version before, because somebody else has written it', async () => {
    await store([paragraph('mine', 'My own words')]);
    await change('PUT', '', { markdown: 'New' }, await withVersion());
    const { results } = await env.DB.prepare(
      'SELECT written_by, replaced_at FROM content_versions ORDER BY revision DESC',
    ).all();
    expect(results[0]).toMatchObject({ written_by: 'browser' });
  });
});

describe('content that would not work in the app is refused', () => {
  it.each([
    [
      'an unknown kind',
      [{ type: 'warning' }],
      /does not know the kind "warning". Use one of paragraph/,
    ],
    [
      'an unknown property',
      [{ type: 'heading', props: { size: 2 } }],
      /"heading" has no "size". It has .*level/,
    ],
    [
      'a wrong value',
      [{ type: 'heading', props: { level: 9 } }],
      /blocks.0.props.level: has to be one of 1, 2/,
    ],
    [
      'an unknown style',
      [{ type: 'paragraph', content: [{ type: 'text', text: 'x', styles: { big: true } }] }],
      /there is no "big", only bold/,
    ],
    ['text instead of a list', [{ type: 'paragraph', content: 'x' }], /blocks.0.content/],
    [
      'formatted code',
      [{ type: 'codeBlock', content: [{ type: 'text', text: 'x', styles: { bold: true } }] }],
      /code has no formatting/,
    ],
    [
      'a nested mistake',
      [{ type: 'paragraph', children: [{ type: 'nope' }] }],
      /blocks.0.children.0/,
    ],
    [
      'a table with holes',
      [
        {
          type: 'table',
          content: { type: 'tableContent', rows: [{ cells: [[], []] }, { cells: [[]] }] },
        },
      ],
      /the same number in every row/,
    ],
    [
      'an unknown property of a cell',
      [
        {
          type: 'table',
          content: {
            type: 'tableContent',
            rows: [{ cells: [{ type: 'tableCell', content: [], props: { size: 2 } }] }],
          },
        },
      ],
      /blocks.0.content: a table has no "size"/,
    ],
    [
      'the same id twice',
      [
        { id: 'a', type: 'divider' },
        { id: 'a', type: 'divider' },
      ],
      /two blocks with the id "a"/,
    ],
    [
      'a file that does not exist',
      [{ type: 'image', props: { url: 'attachment:att_nope' } }],
      /There is no file "att_nope"/,
    ],
    [
      'a drawing that does not exist',
      [{ type: 'drawing', props: { drawingId: 'drw_nope' } }],
      /Nobody but the user can draw/,
    ],
  ])('%s', async (_, sent, message) => {
    const answer = await change('POST', '/blocks', { blocks: sent });
    expect(answer.error?.message).toMatch(message);
    expect((await read('blocks')).error?.code).toBe('not_found');
  });
});

it('keeps a text as it was before each job of a program, however fast they follow each other', async () => {
  await change('POST', '/blocks', { markdown: 'One' });
  for (const markdown of ['Two', 'Three']) {
    const headers = { ...(await withVersion()), 'X-HaoStudy-Job': markdown };
    await change('PUT', '', { markdown }, headers);
  }
  const { earlier } = await readVersions(env.DB, program.workspaceId, 'documents', `doc_${id}`);
  const plainTexts = earlier.map(async ({ revision }) => {
    const version = await readVersion(
      env.DB,
      program.workspaceId,
      'documents',
      `doc_${id}`,
      revision,
    );
    return (JSON.parse(version) as { value: { plainText: string } }).value.plainText;
  });
  expect(await Promise.all(plainTexts)).toEqual(['Two', 'One']);
  expect(earlier.map(({ writtenBy }) => writtenBy)).toEqual(['key: Copilot', 'key: Copilot']);
});

describe('columns', () => {
  const MARKDOWN = `<columns>
<column>

Left

</column>

<column width="2">

Right

- One

</column>
</columns>`;
  const sketch = async () =>
    (await read('parts')).parts!.map(({ depth, markdown }) => '  '.repeat(depth) + markdown);
  const idOf = async (text: string) =>
    (await read('parts')).parts!.find(({ markdown }) => markdown === text)!.id;
  beforeEach(async () => {
    await change('POST', '/blocks', { markdown: MARKDOWN });
  });

  it('are read as they were written, and each block in them can be changed', async () => {
    expect(await read('markdown')).toMatchObject({ markdown: `${MARKDOWN}\n`, isComplete: true });
    expect(await sketch()).toEqual([
      '<columns>',
      '  <column>',
      '    Left',
      '  <column width="2">',
      '    Right',
      '    - One',
    ]);
    await change('POST', '/blocks', { markdown: 'New', after: await idOf('Left') });
    await change('PUT', `/blocks/${await idOf('<column width="2">')}`, {
      markdown: 'Other\n\nwords',
    });
    await change('POST', '/blocks', {
      markdown: 'Third\n\ncolumn',
      after: await idOf('<column>'),
    });
    // Without its children, they stay.
    await change('PUT', `/blocks/${await idOf('<column width="2">')}`, {
      blocks: [{ type: 'column', props: { width: 1.5 } }],
    });
    expect(await sketch()).toEqual([
      '<columns>',
      '  <column>',
      '    Left',
      '    New',
      '  <column>',
      '    Third',
      '    column',
      '  <column width="1.5">',
      '    Other',
      '    words',
    ]);
  });

  it('are none any more when only one is left, and its blocks stay', async () => {
    await change('DELETE', `/blocks/${await idOf('Left')}`);
    expect(await sketch()).toEqual(['Right', '- One']);
  });

  it.each([
    ['one column', [{ type: 'column', children: [{ type: 'paragraph' }] }]],
    ['other blocks', [{ type: 'paragraph' }, { type: 'paragraph' }]],
    [
      'an empty column',
      [
        { type: 'column', children: [{ type: 'paragraph' }] },
        { type: 'column', children: [] },
      ],
    ],
    [
      'columns in columns',
      [
        { type: 'column', children: [{ type: 'columnList', children: [] }] },
        { type: 'column', children: [{ type: 'paragraph' }] },
      ],
    ],
  ])('are refused with %s in the list', async (_, children) => {
    const { error } = await change('POST', '/blocks', {
      blocks: [{ type: 'columnList', children }],
    });
    expect(error?.code).toBe('bad_request');
    expect(error?.message).toMatch(/column/);
  });
});
