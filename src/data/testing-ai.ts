import type { WorkspaceSnapshot } from '@/contract';

/** Uses a tool like an AI with a key. */
type Call = (tool: string, input: object) => Promise<unknown>;

const paragraph = 'The application asks the cache first, and the database only when it has to. ';
const CODE =
  '```java\nvar value = cache.get(key);\nif (value == null) value = database.read(key);\n```';
const SECTION = `## How it works\n\n${paragraph.repeat(4)}It is **fast**, but \`stale\`.\n\n- one\n- two\n  - inner\n\n${CODE}\n\n`;
const textOf = (characters: number) =>
  SECTION.repeat(characters / SECTION.length + 1).slice(0, characters);
const numbers = (count: number) => Array.from({ length: count }, (_, index) => index);

/** What AIs ask for and write, mostly the largest that a tool gives or takes at once. */
export function aiActions(
  call: Call,
  {
    collections: { boardNodes, concepts, questions },
    documents,
    fileId,
  }: WorkspaceSnapshot & { fileId: string },
): [string, (run: number) => Promise<unknown>][] {
  const longest = documents
    .filter(({ id }) => id !== 'doc_stress')
    .toSorted((a, b) => b.blocks.length - a.blocks.length)[0]!;
  const { id } = concepts.find(({ documentId }) => documentId === longest.id)!;
  const boards = Map.groupBy(boardNodes, ({ boardId }) => boardId);
  const [board] = [...boards].toSorted(([, a], [, b]) => b.length - a.length)[0]!;
  return [
    ['AI: what there is', () => call('get_overview', {})],
    ['AI: search', () => call('search', { query: 'cache' })],
    ['AI: a concept with everything', () => call('fetch', { id })],
    ['AI: the largest board', () => call('fetch', { id: board })],
    ['AI: what would go with it', () => call('preview_deletion', { boardIds: [board] })],
    ['AI: 200 concepts', () => call('list_records', { kind: 'concepts', limit: 200 })],
    [
      'AI: what to practice',
      () => call('list_records', { kind: 'questions', needsPractice: true, sort: 'practice' }),
    ],
    ['AI: a question with everything', () => call('fetch', { id: questions[0]!.id })],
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
            description: paragraph,
            markdown: textOf(490),
          })),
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
