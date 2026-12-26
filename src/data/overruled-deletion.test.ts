import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addConceptToBoard,
  createBoard,
  createRelationship,
  createTopic,
  deleteConcepts,
  deleteQuestions,
  deleteRelationships,
  recordReview,
  removeNodesFromBoard,
  setRelationshipsHidden,
  updateConcepts,
  updateQuestions,
  type Tx,
} from '@/domain';
import { openApp, resetBrowser, type App } from './testing-tabs';

/**
 * Something is deleted on a computer without a connection, and edited on another one afterwards. The later one of the
 * two counts, so it stays. Then everything that would have gone with it has to stay as well.
 */
beforeEach(resetBrowser);

const run = <T>(app: App, change: (tx: Tx) => T): T => app.transact({ label: 'Change' }, change);
const storedIn = async (app: App) => (await app.gateway.loadWorkspace())!.collections;
const eventually = (check: () => void) => vi.waitFor(check, { timeout: 8000, interval: 5 });

/** Two computers with a question that was answered twice, about a concept that is connected and on a board. */
async function openTwoComputers() {
  const a = await openApp();
  const redis = a.addConcept('Redis');
  const kafka = a.addConcept('Kafka');
  const asked = a.addQuestion('What is Redis?', { conceptIds: [redis.id] });
  const other = a.addQuestion('What is Kafka?', { conceptIds: [kafka.id] });
  const board = run(a, (tx) => createBoard(tx, { name: 'Systems' }));
  const link = run(a, (tx) => createRelationship(tx, { sourceId: redis.id, targetId: kafka.id }))!;
  run(a, (tx) => {
    for (const [index, { id }] of [redis, kafka].entries()) {
      addConceptToBoard(tx, board.id, id, { x: index * 300, y: 0 });
    }
    setRelationshipsHidden(tx, board.id, [link.id], true);
    for (const { id } of [asked, asked, other]) recordReview(tx, id, 3);
  });
  await a.persistence.flush();
  const b = await openApp({ on: 2 });
  return { a, b, redis, kafka, asked, other, board, link };
}
const nodesOf = (app: App, conceptId: string) =>
  [...app.useEntities.getState().boardNodes.values()].flatMap((node) =>
    node.conceptId === conceptId ? [node.id] : [],
  );
type Setup = Awaited<ReturnType<typeof openTwoComputers>>;

/** `a` deletes something, `b` edits it a moment later, and then `a` has a connection again. */
async function meet({ a, b }: Setup, deletes: () => void, edits: () => void): Promise<void> {
  a.control.isOffline = true;
  deletes();
  await new Promise((resolve) => setTimeout(resolve, 5));
  edits();
  await b.persistence.flush();
  a.control.isOffline = false;
  await a.persistence.flush();
  await b.checkNow();
}

describe('a deletion that was overruled', () => {
  it('leaves a question with its reviews', async () => {
    const setup = await openTwoComputers();
    const { a, b, asked } = setup;
    await meet(
      setup,
      () => run(a, (tx) => deleteQuestions(tx, [asked.id])),
      () => run(b, (tx) => updateQuestions(tx, [asked.id], { title: 'What is Redis for?' })),
    );
    const { questions, questionReviews } = await storedIn(b);
    expect(questions.find(({ id }) => id === asked.id)).toMatchObject({
      title: 'What is Redis for?',
      reviewCount: 2,
    });
    expect(questionReviews.filter(({ questionId }) => questionId === asked.id)).toHaveLength(2);
    for (const app of [a, b]) expect(app.useEntities.getState().questionReviews.size).toBe(3);
    expect(a.useSaveStatus.getState()).toMatchObject({ phase: 'saved', unsaved: 0 });
  });

  it('leaves a concept with its connections, its places and its questions', async () => {
    const setup = await openTwoComputers();
    const { a, b, redis, kafka, asked, board, link } = setup;
    const topic = run(a, (tx) => createTopic(tx, { name: 'Storage' }));
    const links = { conceptIds: [kafka.id, redis.id], topicIds: [topic.id] };
    run(a, (tx) => updateQuestions(tx, [asked.id], links));
    const before = await storedIn(a);
    await meet(
      setup,
      () => run(a, (tx) => deleteConcepts(tx, [redis.id])),
      () => run(b, (tx) => updateConcepts(tx, [redis.id], { description: 'In-memory' })),
    );
    const after = await storedIn(b);
    expect(after.concepts.find(({ id }) => id === redis.id)?.description).toBe('In-memory');
    expect(after.relationships).toMatchObject(before.relationships);
    expect(after.boardNodes).toMatchObject(before.boardNodes);
    const question = after.questions.find(({ id }) => id === asked.id)!;
    expect(new Set(question.conceptIds)).toEqual(new Set([redis.id, kafka.id]));
    expect(question.topicIds).toEqual([topic.id]);
    // It was hidden there on purpose.
    expect(after.boards.find(({ id }) => id === board.id)?.hiddenRelationshipIds).toEqual([
      link.id,
    ]);
    await eventually(() => expect(a.useEntities.getState().boardNodes.size).toBe(2));
  });

  it('does not bring back what was deleted on its own before', async () => {
    const setup = await openTwoComputers();
    const { a, b, redis, board, link } = setup;
    await meet(
      setup,
      () => {
        run(a, (tx) => deleteRelationships(tx, [link.id]));
        run(a, (tx) => removeNodesFromBoard(tx, board.id, nodesOf(a, redis.id)));
        run(a, (tx) => deleteConcepts(tx, [redis.id]));
      },
      () => run(b, (tx) => updateConcepts(tx, [redis.id], { description: 'In-memory' })),
    );
    const { concepts, relationships, boardNodes, questions } = await storedIn(b);
    expect(concepts).toHaveLength(2);
    expect(relationships).toEqual([]);
    expect(boardNodes.some(({ conceptId }) => conceptId === redis.id)).toBe(false);
    expect(questions.filter(({ conceptIds }) => conceptIds.includes(redis.id))).toHaveLength(1);
  });

  it('still deletes everything else that was chosen with it', async () => {
    const setup = await openTwoComputers();
    const { a, b, redis, kafka, asked, other } = setup;
    await meet(
      setup,
      () => {
        run(a, (tx) => deleteQuestions(tx, [asked.id, other.id]));
        run(a, (tx) => deleteConcepts(tx, [redis.id, kafka.id]));
      },
      () => {
        run(b, (tx) => updateQuestions(tx, [asked.id], { title: 'What is Redis for?' }));
        run(b, (tx) => updateConcepts(tx, [redis.id], { description: 'In-memory' }));
      },
    );
    const after = await storedIn(b);
    expect(after.questions).toMatchObject([{ id: asked.id, conceptIds: [redis.id] }]);
    expect(after.questionReviews).toHaveLength(2);
    expect(after.concepts.map(({ id }) => id)).toEqual([redis.id]);
    expect(after.relationships).toEqual([]);
    expect(after.boardNodes).toMatchObject([{ conceptId: redis.id }]);
    expect(a.useSaveStatus.getState()).toMatchObject({ phase: 'saved', unsaved: 0 });
  });

  it('leaves everything as well when the computer was switched off in between', async () => {
    const setup = await openTwoComputers();
    const { a, b, asked } = setup;
    a.control.isOffline = true;
    run(a, (tx) => deleteQuestions(tx, [asked.id]));
    a.persistence.secure();
    a.close();
    await new Promise((resolve) => setTimeout(resolve, 5));
    run(b, (tx) => updateQuestions(tx, [asked.id], { title: 'What is Redis for?' }));
    await b.persistence.flush();

    const again = await openApp();
    await again.persistence.flush();
    const { questions, questionReviews } = await storedIn(b);
    expect(questions.find(({ id }) => id === asked.id)?.title).toBe('What is Redis for?');
    expect(questionReviews.filter(({ questionId }) => questionId === asked.id)).toHaveLength(2);
  });

  it('does not take back what was written in the questions about it, before or after', async () => {
    const setup = await openTwoComputers();
    const { a, b, redis, kafka, asked } = setup;
    const edit = (patch: object) => run(a, (tx) => updateQuestions(tx, [asked.id], patch));
    await meet(
      setup,
      () => {
        edit({ title: 'A better title' });
        // Two deletions take links from the same question, and only one of them happens.
        edit({ conceptIds: [redis.id, kafka.id] });
        run(a, (tx) => deleteConcepts(tx, [redis.id]));
        run(a, (tx) => deleteConcepts(tx, [kafka.id]));
        edit({ note: 'Learned today' });
      },
      () => run(b, (tx) => updateConcepts(tx, [redis.id], { description: 'In-memory' })),
    );
    for (const { questions } of [await storedIn(b), await storedIn(a)]) {
      expect(questions.find(({ id }) => id === asked.id)).toMatchObject({
        title: 'A better title',
        note: 'Learned today',
        conceptIds: [redis.id],
      });
    }
  });

  it('gives back links and reviews that were not saved yet', async () => {
    const setup = await openTwoComputers();
    const { a, b, redis, asked } = setup;
    let id = '';
    await meet(
      setup,
      () => {
        ({ id } = a.addQuestion('Is Redis fast?', { conceptIds: [redis.id] }));
        run(a, (tx) => recordReview(tx, asked.id, 5));
        run(a, (tx) => deleteConcepts(tx, [redis.id]));
        run(a, (tx) => deleteQuestions(tx, [asked.id]));
      },
      () => {
        run(b, (tx) => updateConcepts(tx, [redis.id], { description: 'In-memory' }));
        run(b, (tx) => updateQuestions(tx, [asked.id], { title: 'What is Redis for?' }));
      },
    );
    const { questions, questionReviews } = await storedIn(b);
    expect(questions.find((question) => question.id === id)?.conceptIds).toEqual([redis.id]);
    expect(questions.find((question) => question.id === asked.id)).toMatchObject({
      title: 'What is Redis for?',
      conceptIds: [redis.id],
      reviewCount: 3,
      confidence: 5,
    });
    expect(questionReviews.filter(({ questionId }) => questionId === asked.id)).toHaveLength(3);
  });
});
