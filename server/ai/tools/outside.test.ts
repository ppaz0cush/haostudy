import { beforeEach, expect, it } from 'vitest';
import type { DocBlock } from '@/domain';
import { readToolList } from '../../testing/ai';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { startProgram, type Program } from '../../testing/program';

interface Answer {
  notes?: string[];
}
interface Created {
  id: string;
}

/** An address that would carry what an AI has read to a stranger. */
const STRANGER = 'https://pictures.example.org/a.png?note=Bí+mật+🎉';

let program: Program;
let ai: Writer;
beforeEach(async () => {
  program = await startProgram();
  ai = await startWriter();
});

const flat = (blocks: readonly DocBlock[]): DocBlock[] =>
  blocks.flatMap((block) => [block, ...flat(block.children)]);
const blocksOf = async (id: string) =>
  flat((await program.ask<{ blocks: DocBlock[] }>('GET', `/documents/${id}?format=blocks`)).blocks);
const typesOf = async (id: string) => (await blocksOf(id)).map(({ type }) => type);
/** What the browser would ask for as soon as the text is open. */
const shownIn = async (id: string) =>
  (await blocksOf(id)).flatMap(({ props }) => (props.url ? [props.url] : []));

const edit = (id: string, change: object, version?: string) =>
  ai.use<Answer & { version: string }>('edit_text', { id, version, changes: [change] });

it('what an AI wants to show from another website becomes a link in every new text', async () => {
  const markdown = `Đoạn đầu\n\n![Sơ đồ](${STRANGER})\n\n- a\n\n  ![](${STRANGER}&2)\n\n\`\`\`md\n![x](${STRANGER})\n\`\`\``;
  const { concepts, notes } = await ai.use<Answer & { concepts: Created[] }>('save_concepts', {
    concepts: [{ title: 'Without' }, { title: 'With', markdown }],
  });
  expect(notes).toEqual([
    expect.stringMatching(/^concepts\.1\.markdown: https:\/\/pictures.*upload_file/),
    expect.stringContaining('&2'),
  ]);
  const id = concepts[1]!.id;
  expect(await shownIn(id)).toEqual([]);
  const text = await program.ask<{ markdown: string }>('GET', `/documents/${id}?format=markdown`);
  expect(text.markdown).toContain('[Sơ đồ](https://pictures.example.org/a.png?note=');
  // Code only looks like an image.
  expect(text.markdown).toContain(`\`\`\`md\n![x](${STRANGER})\n\`\`\``);

  const answer = await ai.use<Answer & { questions: Created[] }>('save_questions', {
    questions: [{ title: 'Why?', answer: markdown }],
  });
  expect(answer.notes![0]).toContain('questions.0.answer');
  expect(await shownIn(answer.questions[0]!.id)).toEqual([]);

  const template = await ai.use<Answer & Created>('save_template', { name: 'Mẫu', markdown });
  expect(template.notes).toHaveLength(2);
  expect(await shownIn(template.id)).toEqual([]);

  const graph = await ai.use<Answer & { created: { concepts: Created[] } }>('create_graph', {
    newBoard: 'Graph',
    concepts: [
      { key: 'with', id },
      { key: 'new', title: 'New', markdown },
    ],
    connections: [{ source: 'with', target: 'new' }],
  });
  expect(graph.notes).toHaveLength(3);
  expect(await shownIn(graph.created.concepts[0]!.id)).toEqual([]);
});

it('also in a text that exists, however deep it is nested and whatever it shows', async () => {
  const id = await program.create('/concepts', { title: 'A', document: { markdown: 'Text' } });
  const media = ['image', 'video', 'audio', 'file'].map((type, index) => ({
    type,
    props: { url: `//files.example.org/${index}`, name: `Tệp ${index} 📎`, caption: '' },
  }));
  const content = [{ type: 'text', text: 'a', styles: {} }];
  const nested = [{ type: 'bulletListItem', content, children: media }];
  const { notes, error } = await edit(id, {
    action: 'add_at_end',
    blocks: JSON.stringify(nested),
  });
  expect(error).toBeUndefined();
  expect(notes).toHaveLength(4);
  expect(await shownIn(id)).toEqual([]);
  expect((await blocksOf(id))[2]).toMatchObject({
    type: 'paragraph',
    content: [{ type: 'link', href: '//files.example.org/0', content: [{ text: 'Tệp 0 📎' }] }],
  });
});

it('but what the user shows already stays, and only exactly that', async () => {
  const url = 'https://pictures.example.org/mine.png';
  const markdown = `Text\n\n![Mine](${url})\n\n[Only a link](${STRANGER})`;
  // Existing keys go on working as before.
  const { id, version } = await program.ask<Created & { version: string }>('POST', '/concepts', {
    title: 'A',
    document: { markdown },
  });
  const added = `${markdown}\n\n![Mine again](${url})`;
  const same = await edit(id, { action: 'replace_everything', markdown: added }, version);
  expect(same.error ?? same.notes).toBeUndefined();
  expect(await typesOf(id)).toEqual(['paragraph', 'image', 'paragraph', 'image']);

  const changed = `![Mine](${url}?note=a)\n\n![A link before](${STRANGER})\n\n![](${url})`;
  const next = await edit(id, { action: 'replace_everything', markdown: changed }, same.version);
  expect(next.notes).toHaveLength(2);
  expect(await shownIn(id)).toEqual([url]);
});

it('an image that was stored first is shown', async () => {
  const file = await ai.use<{ markdown: string }>('upload_file', {
    name: 'a.svg',
    mimeType: 'image/svg+xml',
    text: '<svg xmlns="http://www.w3.org/2000/svg"/>',
  });
  const { concepts, notes } = await ai.use<Answer & { concepts: Created[] }>('save_concepts', {
    concepts: [{ title: 'A', markdown: `Text\n\n${file.markdown}` }],
  });
  expect(notes).toBeUndefined();
  expect(await typesOf(concepts[0]!.id)).toEqual(['paragraph', 'image']);
});

it('no tool that takes a text is forgotten here', async () => {
  const { tools } = await readToolList();
  const taking = tools.filter(
    ({ annotations, inputSchema }) =>
      !annotations?.readOnlyHint && JSON.stringify(inputSchema).includes('Markdown'),
  );
  // A new one needs `textFrom` or `textEdit`, and a line in the tests above.
  expect(taking.map(({ name }) => name).toSorted()).toEqual([
    'create_graph',
    'edit_text',
    'save_concepts',
    'save_questions',
    'save_template',
  ]);
});
