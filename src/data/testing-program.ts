import type { WorkspaceSnapshot } from '@/contract';
import type { Concept } from '@/domain';

/** Asks the server like a program with a key, and returns the answer. */
type Ask = <T>(method: string, path: string, content?: object) => Promise<T>;

const paragraph = 'The application asks the cache first, and the database only when it has to. ';
const TEXT = `## How it works\n\n${paragraph.repeat(8)}\n\n- one\n- two\n\n${paragraph.repeat(8)}`;

/** What programs and AI agents ask for, with content like that of the app. */
export function programActions(
  ask: Ask,
  { collections: { concepts }, documents }: WorkspaceSnapshot,
): [string, (run: number) => Promise<unknown>][] {
  // Not the text of 100 pages: converting it takes longer than a request may, and docs/api.md says so.
  const long = documents
    .filter(({ id }) => id !== 'doc_stress')
    .toSorted((a, b) => b.blocks.length - a.blocks.length)[0]!;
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
