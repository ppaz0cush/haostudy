import { afterEach, expect, it, vi } from 'vitest';
import { DRAWING_BLOCK, FALLBACK_RELATIONSHIP_TYPE_ID, type Attempt, type Drawing } from '@/domain';
import { generateMockWorkspace } from '@/mock-data/generate';
import { fitSnapshot } from './fit-snapshot';

afterEach(() => vi.useRealTimers());

it('one text or drawing that is too large does not keep the others from being imported', () => {
  const complete = generateMockWorkspace(Date.parse('2026-12-01T12:00:00.000Z'));
  const { concepts } = complete.collections;
  const [redis, kafka] = concepts.filter(({ documentId }) => documentId !== null);
  const long = 'ü'.repeat(1_000_000);
  const { createdAt, updatedAt } = redis!;
  const draw = (id: string, plainText: string): Drawing => ({
    id,
    content: { format: 'excalidraw', formatVersion: 2, scene: null, files: {}, plainText },
    preview: null,
    conflicts: [],
    createdAt,
    updatedAt,
  });
  const show = (drawingId: string) => ({
    id: `block-${drawingId}`,
    type: DRAWING_BLOCK,
    props: { drawingId },
    children: [],
  });
  const documents = complete.documents.map((document) => {
    if (document.id === redis!.documentId) {
      return { ...document, blocks: [...document.blocks, show('drw_large'), show('drw_small')] };
    }
    return document.id === kafka!.documentId ? { ...document, plainText: long } : document;
  });
  const drawings = [draw('drw_large', long), draw('drw_small', 'Fine')];

  const { snapshot, repairs } = fitSnapshot({ ...complete, documents, drawings });
  expect(repairs).toEqual([
    `A drawing of “${redis!.title}” has 4.0 MB, more than the 1.9 MB that can be stored, and was left out`,
    `The text of “${kafka!.title}” has 2.0 MB, more than the 1.9 MB that can be stored, and was left out`,
  ]);
  expect(snapshot.drawings.map(({ id }) => id)).toEqual(['drw_small']);
  expect(snapshot.documents).toHaveLength(documents.length - 1);
  expect(snapshot.collections.concepts).toHaveLength(concepts.length);
  expect(snapshot.collections.concepts.find(({ id }) => id === kafka!.id)?.documentId).toBeNull();
});

it('the same data becomes the same on another day, so that its import can go on', () => {
  const { collections, ...others } = generateMockWorkspace(Date.parse('2026-12-01T12:00:00.000Z'));
  const [, removed] = collections.concepts.splice(0, 2);
  collections.relationshipTypes = collections.relationshipTypes.filter(
    ({ id }) => id !== FALLBACK_RELATIONSHIP_TYPE_ID,
  );
  const fitOn = (day: string) => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(day) });
    return fitSnapshot({ ...others, collections });
  };
  const first = fitOn('2026-12-02T09:00:00.000Z');
  expect(first.snapshot.collections.relationshipTypes.map(({ id }) => id)).toContain(
    FALLBACK_RELATIONSHIP_TYPE_ID,
  );
  expect(first.snapshot.collections.concepts).not.toContainEqual(removed);
  expect(first.repairs).not.toEqual([]);
  expect(fitOn('2026-12-03T00:05:00.000Z')).toEqual(first);
});

it('says how much of what does not fit together was corrected', () => {
  const complete = generateMockWorkspace(Date.parse('2026-12-01T12:00:00.000Z'));
  const { relationships, boardNodes, questionReviews, questions } = complete.collections;
  const answered = questions.find(({ answerDocumentId }) => answerDocumentId !== null)!;
  const attempt = (id: string, links: Partial<Attempt>): Attempt => ({
    id,
    questionId: '',
    documentId: null,
    reviewId: null,
    plannedMinutes: 45,
    seconds: 600,
    createdAt: complete.collections.questions[0]!.createdAt,
    updatedAt: complete.collections.questions[0]!.createdAt,
    ...links,
  });
  const { snapshot, repairs } = fitSnapshot({
    ...complete,
    documents: complete.documents.filter(({ id }) => id !== answered.answerDocumentId),
    collections: {
      ...complete.collections,
      relationships: relationships.map((relationship, index) =>
        index < 2 ? { ...relationship, targetId: 'cpt_missing' } : relationship,
      ),
      boardNodes: boardNodes.map((node, index) =>
        index === 0 ? { ...node, conceptId: 'cpt_missing' } : node,
      ),
      questionReviews: questionReviews.map((review, index) =>
        index < 3 ? { ...review, questionId: 'qst_missing' } : review,
      ),
      attempts: [
        attempt('atm_1', { questionId: 'qst_missing' }),
        attempt('atm_2', { questionId: answered.id, reviewId: 'rev_missing' }),
        attempt('atm_3', { questionId: answered.id, documentId: 'doc_missing' }),
      ],
    },
  });
  expect(repairs).toEqual([
    '2 connections to a concept that does not exist were left out',
    '1 place on a board that is taken or belongs to nothing was left out',
    '3 reviews of a question that does not exist were left out',
    '1 attempt at a question that does not exist was left out',
    `“${answered.title}” had lost its text already`,
    `“${answered.title}” had lost its text already`,
  ]);
  const { collections } = snapshot;
  expect(collections.questions.find(({ id }) => id === answered.id)?.answerDocumentId).toBeNull();
  expect(collections.relationships).toHaveLength(relationships.length - 2);
  expect(collections.boardNodes).toHaveLength(boardNodes.length - 1);
  expect(collections.questionReviews).toHaveLength(questionReviews.length - 3);
  expect(collections.attempts).toMatchObject([
    { id: 'atm_2', reviewId: null },
    { id: 'atm_3', documentId: null },
  ]);
});

it('pages that are too deep go to the first level, and the user is told', () => {
  const complete = generateMockWorkspace(Date.parse('2026-12-01T12:00:00.000Z'));
  const { createdAt, updatedAt } = complete.collections.concepts[0]!;
  const page = (id: string, parentId: string | null) =>
    ({ id, scope: 'concepts', parentId, name: id, order: 0, createdAt, updatedAt }) as const;
  complete.collections.subpages = [
    page('sub_a', null),
    page('sub_b', 'sub_a'),
    page('sub_c', 'sub_b'),
  ];
  const { snapshot, repairs } = fitSnapshot(complete);
  expect(snapshot.collections.subpages.map(({ parentId }) => parentId)).toEqual([
    null,
    null,
    'sub_b',
  ]);
  expect(repairs).toEqual([
    '1 record with a reference to something that does not exist was corrected',
  ]);
});
