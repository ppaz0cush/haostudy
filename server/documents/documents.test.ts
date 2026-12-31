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

  it.each([
    ['concept', '/concepts'],
    ['question', '/questions'],
  ])('can be added to a %s later', async (type, path) => {
    const owner = await program.create(path, { title: 'Without text' });
    expect((await read('markdown', owner)).error?.message).toMatch(/has no text yet. POST/);
    const written = await program.ask<DocumentChange>('POST', `/documents/${owner}/blocks`, {
      markdown: 'Something',
    });
    expect(await read('text', owner)).toMatchObject({ id: written.id, text: 'Something' });
    expect(await read('text', written.id)).toMatchObject({ owner: { type, id: owner } });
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
      /drawing "drw_nope" does not exist/,
    ],
  ])('%s', async (_, sent, message) => {
    const answer = await change('POST', '/blocks', { blocks: sent });
    expect(answer.error?.message).toMatch(message);
    expect((await read('blocks')).error?.code).toBe('not_found');
  });

  it('a drawing of another text', async () => {
    const other = await program.create('/concepts', { title: 'Owner of the drawing' });
    const drawing = { id: 'd', type: 'drawing', props: { drawingId: 'drw_1' } };
    await program.store([
      {
        table: 'drawings',
        id: 'drw_1',
        value: {
          id: 'drw_1',
          content: '{}',
          plainText: '',
          preview: null,
          conflicts: '[]',
          createdAt: T,
          updatedAt: T,
        },
      },
    ]);
    const shown = await program.ask('POST', `/documents/${other}/blocks`, { blocks: [drawing] });
    expect(shown.error).toBeUndefined();
    const answer = await change('POST', '/blocks', { blocks: [drawing] });
    expect(answer.error?.message).toMatch(/another document shows it already/);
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

describe('a diagram in a text', () => {
  const layer = (name: string): DocBlock => ({
    id: name,
    type: 'drawing',
    props: { drawingId: `drw_${name}`, caption: name },
    children: [],
  });
  const note = (key: string, title: string, children: DocBlock[] = []): DocBlock => ({
    ...paragraph(`note_${key}`, title, { children }),
    type: 'boxNote',
    props: { key },
  });
  const DIAGRAM: DocBlock = {
    id: 'diagram',
    type: 'diagram',
    props: { name: 'Plan' },
    children: [
      layer('overview'),
      layer('details'),
      note('k1', 'Server', [paragraph('words', 'Old words'), COLORED]),
      note('k2', 'Queue'),
    ],
  };
  const inDiagram = async () => (await blocks()).find(({ id: found }) => found === 'diagram')!;
  const send = async (method: string, path: string, content?: unknown) =>
    change(method, path, content, await withVersion());

  beforeEach(async () => {
    await program.ask('POST', `/documents/${id}/blocks`, { markdown: 'x' });
    await store([paragraph('first', 'First'), DIAGRAM]);
  });

  it('can be read with its layers and notes', async () => {
    const { markdown, isComplete } = await read('markdown');
    expect(isComplete).toBe(false);
    expect(markdown).toContain('**Plan**\n\n![overview](');
    expect(markdown).toContain('<summary>Server</summary>\n\nOld words');
  });

  it('gets other words in Markdown, and stays what it is', async () => {
    await send('PUT', '/blocks/note_k1', { markdown: 'Máy chủ' });
    await send('PUT', '/blocks/words', { markdown: 'New words' });
    await send('PUT', '/blocks/note_k2', { markdown: 'Queue\n\nKeeps *everything*.' });
    await send('PUT', '/blocks/diagram', { markdown: '**Better plan**' });
    const now = await inDiagram();
    expect(now.props.name).toBe('Better plan');
    expect(now.children.map(({ type, props }) => [type, props.key ?? props.caption])).toEqual([
      ['drawing', 'overview'],
      ['drawing', 'details'],
      ['boxNote', 'k1'],
      ['boxNote', 'k2'],
    ]);
    expect(await texts()).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Máy chủ'),
        'New words',
        'Keeps *everything*.',
      ]),
    );
    expect(now.children[2]!.children[1]).toEqual(COLORED);
  });

  it('does not lose formatting in a note without a word', async () => {
    const answer = await send('PUT', '/blocks/note_k1', { markdown: 'Server\n\nOther' });
    expect(answer.error).toMatchObject({
      code: 'loses_formatting',
      message: expect.stringContaining('"colored"'),
    });
    expect(await inDiagram()).toEqual(DIAGRAM);
  });

  it.each<[string, (children: DocBlock[]) => DocBlock[]]>([
    ['without a layer', (children) => children.slice(1)],
    ['with layers in another order', ([a, b, ...rest]) => [b!, a!, ...rest]],
    ['without a note', (children) => children.slice(0, -1)],
    ['with another note', (children) => [...children, note('k3', 'New')]],
    [
      'with a note of the same key',
      (children) => children.with(3, { ...note('k1', 'Queue'), id: 'note_k2' }),
    ],
    ['with text between its layers', (children) => [paragraph('new', 'x'), ...children]],
    [
      'with text below a layer',
      ([first, ...rest]) => [{ ...first!, children: [paragraph('new', 'x')] }, ...rest],
    ],
  ])('is refused %s', async (_, change_) => {
    const answer = await send('PUT', '/blocks/diagram', {
      blocks: [{ ...DIAGRAM, children: change_(DIAGRAM.children) }],
    });
    expect(answer.error?.code).toBe('forbidden');
    expect(await inDiagram()).toEqual(DIAGRAM);
  });

  it('does not disappear from a point whose nested ones are written anew', async () => {
    const point = paragraph('point', 'Point', { type: 'bulletListItem', children: [DIAGRAM] });
    await store([point]);
    const answer = await send('PUT', '/blocks/point', { markdown: '- Point\n  - Nested' });
    expect(answer.error?.code).toBe('loses_formatting');
    expect(await blocks()).toEqual([point]);
  });

  it('stays when a point far above it gets another word', async () => {
    const inner = paragraph('sub', 'Inner', {
      type: 'bulletListItem',
      children: [DIAGRAM, { ...COLORED, id: 'red' }],
    });
    await store([paragraph('point', 'Pont', { type: 'bulletListItem', children: [inner] })]);
    const { markdown } = await read('markdown');
    const answer = await send('PUT', '/blocks/point', {
      markdown: markdown!.replace('Pont', 'Point'),
    });
    expect(answer.error).toBeUndefined();
    const [now] = await blocks();
    expect(now!.children).toEqual([inner]);
    expect((await read('text')).text).toContain('Point');
  });

  it('is only added by the user, and can be taken out', async () => {
    const added = await send('POST', '/blocks', {
      blocks: [{ type: 'diagram', props: { name: 'Mine' } }],
    });
    expect(added.error?.message).toMatch(/only the user can add a diagram/);
    const loose = await send('POST', '/blocks', { blocks: [{ type: 'boxNote' }] });
    expect(loose.error?.code).toBe('forbidden');
    await send('DELETE', '/blocks/diagram');
    expect(await blocks()).toHaveLength(1);
  });
});
