import type { WorkspaceSnapshot } from '@/contract';

/** Uses a tool like an AI with a key. */
type Call = (tool: string, input: object) => Promise<unknown>;

const paragraph = 'The application asks the cache first, and the database only when it has to. ';
const CODE =
  '```java\nvar value = cache.get(key);\nif (value == null) value = database.read(key);\n```';
const SECTION = `## How it works\n\n${paragraph.repeat(4)}It is **fast**, but \`stale\`.\n\n- one\n- two\n  - inner\n\n${CODE}\n\n`;
const textOf = (characters: number) =>
  SECTION.repeat(characters / SECTION.length + 1).slice(0, characters);
/** As many characters as one call takes, with what JSON has to escape. Another one each time: what the database knows is not stored again, and a second measurement has a storage of its own. */
const pageOf = (run: number) => {
  const row = `<li class="done" data-id="${run}-${crypto.randomUUID()}">\n  <b>Bước ${run}</b>: đọc “cache” trước 🎯\n</li>\n`;
  return `${row.repeat(200_000 / row.length).slice(0, 199_000)}<!-- more -->`;
};
const numbers = (count: number) => Array.from({ length: count }, (_, index) => index);

/** What AIs ask for and write, mostly the largest that a tool gives or takes at once. */
export function aiActions(
  call: Call,
  { collections: { concepts }, documents, fileId }: WorkspaceSnapshot & { fileId: string },
): [string, (run: number) => Promise<unknown>][] {
  const longest = documents.toSorted((a, b) => b.blocks.length - a.blocks.length)[0]!;
  const { id } = concepts.find(({ documentId }) => documentId === longest.id)!;
  return [
    ['AI: what there is', () => call('get_overview', {})],
    ['AI: search', () => call('search', { query: 'cache' })],
    ['AI: a concept with everything', () => call('fetch', { id })],
    ['AI: what would go with it', () => call('preview_deletion', { conceptIds: [id] })],
    ['AI: 200 concepts', () => call('list_records', { kind: 'concepts', limit: 200 })],
    ['AI: three steps around a concept', () => call('get_graph', { of: id, depth: 3, limit: 300 })],
    ['AI: the longest document', () => call('read_text', { id })],
    ['AI: a part of a large file', () => call('get_file', { id: fileId, from: 200_000 })],
    ['AI: the trash', () => call('list_trash', {})],
    ['AI: the history of a concept', () => call('get_history', { id })],
    ['AI: the settings', () => call('get_settings', {})],
    [
      'AI, at most: 50 new concepts',
      (run) =>
        call('save_concepts', {
          job: 'Measure',
          concepts: numbers(50).map((index) => ({
            title: `Concept ${index} of ${run}`,
            markdown: textOf(490),
          })),
        }),
    ],
    [
      'AI, at most: a new page in Render',
      (run) =>
        call('save_render_page', { job: 'Measure', title: `Page ${run}`, html: pageOf(run) }),
    ],
    [
      'AI, at most: a passage of a page in Render',
      (run) =>
        call('save_render_page', {
          job: 'Measure',
          id: `page-${run}`,
          find: '<!-- more -->',
          html: pageOf(run),
        }),
    ],
    [
      'AI: five changes in the longest document',
      (run) =>
        call('edit_text', {
          job: 'Measure',
          id,
          changes: numbers(5).map((index) => ({
            action: 'add_after',
            blockId: longest.blocks[Math.floor(longest.blocks.length / 2)]!.id,
            markdown: `${run} ${index} ${paragraph}`,
          })),
        }),
    ],
  ];
}
