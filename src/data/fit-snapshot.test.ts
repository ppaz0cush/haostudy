import { afterEach, expect, it, vi } from 'vitest';
import { DRAWING_BLOCK, FALLBACK_RELATIONSHIP_TYPE_ID } from '@/domain';
import { fitSnapshot } from './fit-snapshot';
import { generate } from './testing-demo';

/** A backup can contradict itself after somebody has edited it, or after a mistake. It is restored as far as it goes, and says what it has lost. */
afterEach(() => vi.useRealTimers());

const withPages = () => {
  const complete = generate('demo');
  const pages = complete.collections.concepts.filter(({ documentId }) => documentId !== null);
  return { complete, one: pages[0]!, other: pages[1]! };
};

it('leaves everything as it is when nothing is wrong', () => {
  const complete = generate('demo');
  expect(fitSnapshot(complete)).toEqual({ snapshot: complete, repairs: [] });
});

it('does without one text or drawing that is too large', () => {
  const { complete, one, other } = withPages();
  const long = 'ü'.repeat(1_000_000);
  const drawing = (id: string, plainText: string) => ({
    id,
    content: { format: 'excalidraw', formatVersion: 2, scene: null, files: {}, plainText },
    preview: null,
    conflicts: [],
    createdAt: one.createdAt,
    updatedAt: one.updatedAt,
  });
  const show = (drawingId: string) => ({
    id: `block-${drawingId}`,
    type: DRAWING_BLOCK,
    props: { drawingId },
    children: [],
  });
  const documents = complete.documents.map((document) => {
    if (document.id === one.documentId) {
      return { ...document, blocks: [...document.blocks, show('drw_large'), show('drw_small')] };
    }
    return document.id === other.documentId ? { ...document, plainText: long } : document;
  });
  const drawings = [
    ...complete.drawings,
    drawing('drw_large', long),
    drawing('drw_small', 'Vừa 🐢'),
  ];

  const { snapshot, repairs } = fitSnapshot({ ...complete, documents, drawings });
  expect(repairs).toEqual([
    `A drawing of “${one.title}” has 4.0 MB, more than the 1.9 MB that can be stored, and was left out`,
    `The text of “${other.title}” has 2.0 MB, more than the 1.9 MB that can be stored, and was left out`,
  ]);
  expect(snapshot.drawings).toHaveLength(drawings.length - 1);
  expect(snapshot.documents).toHaveLength(documents.length - 1);
  const { concepts } = snapshot.collections;
  expect(concepts).toHaveLength(complete.collections.concepts.length);
  expect(concepts.find(({ id }) => id === other.id)?.documentId).toBeNull();
});

it('makes the same of the same data on another day, so that its import can go on', () => {
  const { collections, ...others } = generate('demo');
  const [, removed] = collections.concepts.splice(0, 2);
  collections.relationshipTypes = collections.relationshipTypes.filter(
    ({ id }) => id !== FALLBACK_RELATIONSHIP_TYPE_ID,
  );
  const fitOn = (day: string) => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(day) });
    return fitSnapshot({ ...others, collections });
  };
  const first = fitOn('2027-02-02T09:00:00.000Z');
  expect(first.snapshot.collections.relationshipTypes.map(({ id }) => id)).toContain(
    FALLBACK_RELATIONSHIP_TYPE_ID,
  );
  expect(first.snapshot.collections.concepts).not.toContainEqual(removed);
  expect(fitOn('2027-02-03T00:05:00.000Z')).toEqual(first);
});

it('says how much of what does not fit together was corrected', () => {
  const { complete, one } = withPages();
  const { relationships, practiceResults, tableViews, topics, choices } = complete.collections;
  const { snapshot, repairs } = fitSnapshot({
    ...complete,
    documents: complete.documents.filter(({ id }) => id !== one.documentId),
    collections: {
      ...complete.collections,
      relationships: relationships.map((line, index) =>
        index < 2
          ? { ...line, targetId: 'cpt_missing' }
          : index === 2
            ? { ...line, typeId: 'rlt_missing' }
            : line,
      ),
      practiceResults: practiceResults.map((result, index) =>
        index < 3 ? { ...result, conceptId: 'cpt_missing' } : result,
      ),
      tableViews: [...tableViews, { ...tableViews[0]!, id: 'tbv_lost', folderId: 'fol_missing' }],
      choices: [...choices, { ...choices[0]!, id: 'cho_lost', fieldId: 'fld_missing' }],
      topics: [...topics, { ...topics[0]!, id: 'top_lost', parentId: 'top_missing' }],
    },
  });
  expect(repairs).toEqual([
    '2 lines to a concept that does not exist were left out',
    '1 line of a kind that does not exist was made “related to”',
    '1 choice of a field that does not exist was left out',
    '1 table view in a folder that does not exist was left out',
    '3 results of a concept that does not exist were left out',
    expect.stringMatching(/^\d+ records? with a reference to something that does not exist/),
    `“${one.title}” had lost its text already`,
  ]);
  const { collections } = snapshot;
  expect(collections.concepts.find(({ id }) => id === one.id)?.documentId).toBeNull();
  expect(collections.topics.find(({ id }) => id === 'top_lost')?.parentId).toBeNull();
  expect(collections.relationships).toHaveLength(relationships.length - 2);
  expect(collections.practiceResults).toHaveLength(practiceResults.length - 3);
});
