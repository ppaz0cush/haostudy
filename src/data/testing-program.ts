import type { FoundPage, TrashPage, WorkspaceSnapshot } from '@/contract';
import type { Concept } from '@/domain';

/** Asks the server like a program with a key, and returns the answer. */
type Ask = <T>(method: string, path: string, content?: object, job?: string) => Promise<T>;

const paragraph = 'The application asks the cache first, and the database only when it has to. ';
const TEXT = `## How it works\n\n${paragraph.repeat(8)}\n\n- one\n- two\n\n${paragraph.repeat(8)}`;

/** What programs and AI agents ask for, with content like that of the app. */
export function programActions(
  ask: Ask,
  { collections: { boardNodes, concepts }, documents }: WorkspaceSnapshot,
): [string, (run: number) => Promise<unknown>][] {
  const byLength = documents.toSorted((a, b) => b.blocks.length - a.blocks.length);
  const longest = concepts.find(({ documentId }) => documentId === byLength[0]!.id)!;
  // Not the text of 100 pages: converting it takes longer than a request may, and docs/api.md says so.
  const long = byLength.find(({ id }) => id !== 'doc_stress')!;
  const [first, second] = concepts as [Concept, Concept];
  const boards = Map.groupBy(boardNodes, ({ boardId }) => boardId);
  const [largest] = [...boards].toSorted(([, a], [, b]) => b.length - a.length)[0]!;
  const add = (run: number) =>
    ask<{ id: string }>('POST', '/concepts', {
      title: `New ${run}`,
      topicIds: first.topicIds,
      document: { markdown: TEXT },
    });
  const drawGraph = async (job: string) => {
    const board = await ask<{ id: string }>('POST', '/boards', { name: job }, job);
    const nodes: { id: string }[] = [];
    for (let index = 0; index < 40; index++) {
      nodes.push(await ask('POST', '/concepts', { title: `Node ${index}` }, job));
    }
    const conceptIds = nodes.map(({ id }) => id);
    const places = conceptIds.map((conceptId, index) => ({ conceptId, x: index * 300, y: 0 }));
    await ask('POST', `/boards/${board.id}/nodes`, { nodes: places }, job);
    for (let index = 0; index < 100; index++) {
      const [sourceId, targetId] = [index, index + 1 + Math.floor(index / 40)].map(
        (place) => conceptIds[place % 40],
      );
      await ask('POST', '/connections', { sourceId, targetId, kindId: 'rlt_related' }, job);
    }
  };
  const writeTexts = async (job: string) => {
    const written = concepts.filter(({ documentId }) => documentId && documentId !== 'doc_stress');
    for (const { id } of written.slice(0, 20)) {
      await ask('POST', `/documents/${id}/blocks`, { markdown: TEXT }, job);
    }
  };
  /** Takes back what the latest job has done, and brings it back. Every request does a part of it. */
  const undoAndBringBack = async () => {
    const { items } = await ask<{ items: { id: string }[] }>('GET', '/ai-activity?limit=1');
    for (const action of ['undo', 'bring-back']) {
      for (let left = 1; left > 0;) {
        ({ left } = await ask<{ left: number }>('POST', `/ai-activity/${items[0]!.id}/${action}`));
      }
    }
  };
  return [
    ['Program: what there is', () => ask('GET', '/overview')],
    ['Program: a page of concepts', () => ask('GET', '/concepts?limit=50')],
    ['Program: a concept with everything', () => ask('GET', `/concepts/${first.id}`)],
    [
      'Program: first search',
      async () => {
        // Each request prepares some of the texts, until all of them are ready.
        while ((await ask<FoundPage>('GET', '/search?query=cache&partial=no')).isIncomplete);
      },
    ],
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
      'Program: restore the largest board',
      async () => {
        await ask('DELETE', `/boards/${largest}`);
        const { id } = await ask<{ id: string }>('GET', '/workspace');
        const { entries } = await ask<TrashPage>('GET', `/workspaces/${id}/trash`);
        await ask('POST', `/trash/${entries[0]!.step}/restore`);
      },
    ],
    [
      'Program: create 50 concepts',
      async (run) => {
        // Once is enough: that is 50 requests.
        if (run > 0) return;
        for (let index = 0; index < 50; index++) await add(1000 + index);
      },
    ],
    [
      'Undo a graph of 40 concepts',
      async (run) => {
        if (run === 0) await drawGraph('Graph');
        await undoAndBringBack();
      },
    ],
    [
      'Undo 20 changed texts',
      async (run) => {
        if (run === 0) await writeTexts('Texts');
        await undoAndBringBack();
      },
    ],
    ['Open the AI activity', () => ask('GET', '/ai-activity')],
  ];
}
