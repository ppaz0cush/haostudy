import type { WorkspaceSnapshot } from '@/contract';

/** Uses a tool like an AI with a key. */
type Call = (tool: string, input: object) => Promise<unknown>;

/** What AIs ask for, mostly the largest that a tool gives at once. */
export function aiActions(
  call: Call,
  {
    collections: { boardNodes, concepts, questions },
    documents,
    fileId,
  }: WorkspaceSnapshot & { fileId: string },
): [string, () => Promise<unknown>][] {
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
  ];
}
