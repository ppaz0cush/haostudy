import type { WorkspaceSnapshot } from '@/contract';
import type { Concept } from '@/domain';

/** Asks the server like a program with a key, and returns the answer. */
type Ask = <T>(method: string, path: string, content?: object) => Promise<T>;

const paragraph = 'The application asks the cache first, and the database only when it has to. ';
const TEXT = `## How it works\n\n${paragraph.repeat(8)}\n\n- one\n- two\n\n${paragraph.repeat(8)}`;

const byLength = (documents: WorkspaceSnapshot['documents']) =>
  documents.toSorted((a, b) => b.blocks.length - a.blocks.length);
/** Not the text of 100 pages: converting it takes longer than a request may, and docs/api.md says so. */
const longUsual = (documents: WorkspaceSnapshot['documents']) =>
  byLength(documents).find(({ id }) => id !== 'doc_stress')!;

/** What programs and AI agents ask for, with content like that of the app. */
export function programActions(
  ask: Ask,
  { collections: { concepts }, documents }: WorkspaceSnapshot,
): [string, (run: number) => Promise<unknown>][] {
  const [longestDocument] = byLength(documents);
  const longest = concepts.find(({ documentId }) => documentId === longestDocument!.id)!;
  const long = longUsual(documents);
  const [first, second] = concepts as [Concept, Concept];
  const add = (run: number) =>
    ask<{ id: string }>('POST', '/concepts', {
      title: `New ${run}`,
      topicIds: first.topicIds,
      document: { markdown: TEXT },
    });
  return [
    ['Program: what there is', () => ask('GET', '/overview')],
    ['Program: a page of concepts', () => ask('GET', '/concepts?limit=50')],
    ['Program: a concept with everything', () => ask('GET', `/concepts/${first.id}`)],
    ['Program: search', () => ask('GET', '/search?query=cache')],
    [
      'Program: find a passage in the longest document',
      () => ask('GET', `/search?query=${encodeURIComponent(longest.title)}`),
    ],
    ['Program: two steps around a concept', () => ask('GET', `/graph?of=${first.id}&depth=2`)],
    ['Program: the longest document', () => ask('GET', `/documents/${long.id}`)],
    ['Program: create a concept with text', (run) => add(run)],
    [
      'Program: connect two concepts',
      async (run) => {
        const { id } = await add(100 + run);
        const kindId = 'rlt_related';
        await ask('POST', '/connections', { sourceId: id, kindId, targetId: second.id });
      },
    ],
    [
      'Program: add to the longest document',
      () => ask('POST', `/documents/${long.id}/blocks`, { markdown: paragraph }),
    ],
    [
      'Program: delete a concept',
      async (run) => ask('DELETE', `/concepts/${(await add(200 + run)).id}`),
    ],
    [
      'Program: create 50 concepts',
      async (run) => {
        // Once is enough: that is 50 requests.
        if (run > 0) return;
        for (let index = 0; index < 50; index++) await add(1000 + index);
      },
    ],
  ];
}

/** Lets an AI use a tool. */
type Use = (tool: string, input: object) => Promise<void>;

const CODE =
  '```java\nvar value = cache.get(key);\nif (value == null) value = database.read(key);\n```';
const SECTION = `## How it works\n\n${paragraph.repeat(4)}It is **fast**, but \`stale\`.\n\n- one\n- two\n  - inner\n\n${CODE}\n\n`;
const longText = (characters: number) =>
  SECTION.repeat(characters / SECTION.length + 1).slice(0, characters);
const numbers = (count: number) => Array.from({ length: count }, (_, index) => index);

/** With the usual amount, and with the most that an AI can send in one call. */
export function aiActions(
  use: Use,
  { documents }: WorkspaceSnapshot,
): [string, (run: number) => Promise<void>][] {
  const long = longUsual(documents);
  const graph = (concepts: number, connections: number, characters: number) => (run: number) => {
    const last = concepts - 1;
    return use('create_graph', {
      newBoard: `Board ${run}`,
      concepts: numbers(concepts).map((index) => ({
        key: `c${index}`,
        title: `Concept ${index} of ${concepts} in graph ${run}`,
        description: paragraph,
        markdown: longText(characters),
      })),
      connections: numbers(connections).map((index) => ({
        source: `c${index % last}`,
        target: `c${Math.min(last, (index % last) + 1 + (index % 7) + Math.floor(index / last))}`,
      })),
    });
  };
  return [
    ['AI: a graph', graph(12, 16, 500)],
    ['AI, at most: a graph', graph(20, 40, 1390)],
    [
      'AI, at most: 50 concepts',
      (run) =>
        use('save_concepts', {
          concepts: numbers(50).map((index) => ({
            title: `Concept ${index} of ${run}`,
            description: paragraph,
            markdown: longText(490),
          })),
        }),
    ],
    [
      'AI: five changes in the longest document',
      async (run) => {
        const at = long.blocks[Math.floor(long.blocks.length / 2)]!.id;
        await use('edit_text', {
          id: long.id,
          changes: numbers(5).map((index) => ({
            action: 'add_after',
            blockId: at,
            markdown: `${run} ${index} ${paragraph}`,
          })),
        });
      },
    ],
  ];
}
