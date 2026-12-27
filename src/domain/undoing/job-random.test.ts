import { expect, it } from 'vitest';
import { ai, has, he, notesOf, startWorking, state, takeBack, tryOut } from '@/data/testing-jobs';
import {
  addConceptToBoard,
  changeRelationshipType,
  COLLECTION_NAMES,
  correctReview,
  createBoard,
  createConcept,
  createQuestion,
  createRelationship,
  createRelationshipType,
  createSubpage,
  createTopic,
  deleteBoard,
  deleteConcepts,
  deleteQuestions,
  deleteRelationships,
  deleteRelationshipType,
  deleteSubpage,
  deleteTopic,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  idsIn,
  isSameConnection,
  linkConcepts,
  linkFieldsOf,
  moveSubpage,
  recordReview,
  removeNodesFromBoard,
  removeReview,
  reverseRelationship,
  setRelationshipsHidden,
  updateBoardNodes,
  updateConcepts,
  updateQuestions,
  updateRelationship,
  updateTopic,
  type CollectionName,
  type Confidence,
  type Id,
  type RecordRef,
  type Stay,
  type Tx,
} from '..';

/** The same numbers in every run, so that a failure can be repeated. */
function startRolling(seed: number) {
  let last = seed * 7919 + 1;
  return (limit: number) => {
    last = (last * 48271) % 2147483647;
    return last % limit;
  };
}

/** Everything that can be done to the records, with things that are there. The words say who has done it. */
function doSomething(tx: Tx, below: (limit: number) => number, words: string): string {
  const all = <K extends CollectionName>(collection: K) => [...tx.list(collection)];
  const any = (collection: CollectionName): Id => {
    const records = all(collection);
    return records[below(Math.max(records.length, 1))]?.id ?? 'none';
  };
  const some = (collection: CollectionName) =>
    [...new Set([any(collection), any(collection)].slice(0, below(3)))].filter(
      (id) => id !== 'none',
    );
  const rating = () => (1 + below(5)) as Confidence;
  const kind = () =>
    all('relationshipTypes').filter(({ id }) => id !== FALLBACK_RELATIONSHIP_TYPE_ID);
  const actions: Record<string, () => unknown> = {
    createConcept: () =>
      createConcept(tx, { title: words, topicIds: some('topics'), subpageIds: some('subpages') }),
    createTopic: () => createTopic(tx, { name: words }),
    createBoard: () => createBoard(tx, { name: words, topicIds: some('topics') }),
    createKind: () => createRelationshipType(tx, { name: words, directed: below(2) > 0 }),
    createSubpage: () => {
      const parentId = below(2) > 0 ? any('subpages') : null;
      createSubpage(tx, { name: words, scope: 'concepts', parentId });
    },
    moveSubpage: () => {
      moveSubpage(tx, any('subpages'), below(3) > 0 ? any('subpages') : null);
    },
    createQuestion: () => createQuestion(tx, { title: words, conceptIds: some('concepts') }),
    place: () => addConceptToBoard(tx, any('boards'), any('concepts'), { x: below(9), y: 0 }),
    connect: () =>
      createRelationship(tx, {
        sourceId: any('concepts'),
        targetId: any('concepts'),
        typeId: any('relationshipTypes'),
      }),
    review: () => recordReview(tx, any('questions'), rating()),
    correct: () => correctReview(tx, any('questionReviews'), rating()),
    removeReview: () => removeReview(tx, any('questionReviews')),
    rate: () => updateQuestions(tx, some('questions'), { confidence: rating() }),
    rename: () => updateConcepts(tx, some('concepts'), { title: words }),
    renameQuestion: () => updateQuestions(tx, some('questions'), { title: words }),
    file: () => updateConcepts(tx, some('concepts'), { topicIds: some('topics') }),
    fundamentals: () => updateTopic(tx, any('topics'), { fundamentalConceptIds: some('concepts') }),
    label: () => updateRelationship(tx, any('relationships'), { label: words }),
    changeKind: () => changeRelationshipType(tx, any('relationships'), any('relationshipTypes')),
    reverse: () => reverseRelationship(tx, any('relationships')),
    link: () => linkConcepts(tx, any('questions'), some('concepts')),
    hide: () => setRelationshipsHidden(tx, any('boards'), some('relationships'), below(2) > 0),
    move: () => {
      const node = tx.get('boardNodes', any('boardNodes'));
      if (node) updateBoardNodes(tx, node.boardId, [{ id: node.id, x: below(99), y: below(99) }]);
    },
    takeOff: () => {
      const node = tx.get('boardNodes', any('boardNodes'));
      if (node) removeNodesFromBoard(tx, node.boardId, [node.id]);
    },
    deleteConcepts: () => deleteConcepts(tx, some('concepts')),
    deleteTopic: () => deleteTopic(tx, any('topics')),
    deleteKind: () => kind()[0] && deleteRelationshipType(tx, kind()[below(kind().length)]!.id),
    deleteSubpage: () => deleteSubpage(tx, any('subpages')),
    deleteBoard: () => deleteBoard(tx, any('boards')),
    deleteQuestions: () => deleteQuestions(tx, some('questions')),
    disconnect: () => deleteRelationships(tx, some('relationships')),
  };
  const names = Object.keys(actions);
  const name = names[below(names.length)]!;
  actions[name]!();
  return `${words}: ${name}`;
}

const nameOf = (record: object) =>
  Object.entries(record)
    .flatMap(([field, value]) => (['title', 'name', 'label'].includes(field) ? String(value) : []))
    .join();

/** Without what a review says about the one before: it follows the app's own rules, which guess when both are the same. */
const show = () =>
  COLLECTION_NAMES.flatMap((collection) =>
    [...state()[collection].values()].map((record) =>
      JSON.stringify({
        collection,
        ...record,
        updatedAt: undefined,
        createdAt: undefined,
        previousConfidence: undefined,
      }),
    ),
  ).toSorted();

const reasonsOf = (stays: Iterable<[RecordRef, Stay]>) =>
  [...stays].map(([{ id }, { because, fields }]) => [id, because, fields].join(' ')).toSorted();

/** Lets both do something, and knows what may not be missing afterwards. */
function startWatching(seed: number) {
  const below = startRolling(seed);
  const log: string[] = [String(seed)];
  /** What he has written last, unless he or another job has changed or deleted it since. */
  const his = new Map<Id, string>();
  const createdByAi = new Map<Id, string>();
  startWorking();
  return {
    below,
    /** `who` is he, or a job. */
    act(who: string) {
      const had = state();
      const work = (tx: Tx) => log.push(doSomething(tx, below, `${who} ${log.length}`));
      if (who === 'he') he(work);
      else ai(work, who);
      for (const collection of COLLECTION_NAMES) {
        const [old, now] = [had[collection], state()[collection]];
        for (const [id, record] of now) {
          const [name, isNew] = [nameOf(record), !old.has(id)];
          if (who !== 'he' && isNew) createdByAi.set(id, who);
          if (who === 'job' || (!isNew && nameOf(old.get(id)!) === name)) continue;
          if (who === 'he') his.set(id, name);
          else his.delete(id);
        }
        for (const id of old.keys()) if (who !== 'job' && !now.has(id)) his.delete(id);
      }
    },
    /** Somebody can also have worked in texts, which only their owners know here. */
    undo(job: string, limit: number, isWorkedInTexts: boolean) {
      log.push('', ...show(), `undo ${job}, ${limit} at once`);
      const texts = (['concepts', 'questions'] as const).flatMap((collection) =>
        [...state()[collection].keys()].map((id): RecordRef => ({ collection, id })),
      );
      const any = () => texts[below(texts.length)]!;
      const some = <T>(most: number, one: () => T) =>
        Array.from({ length: isWorkedInTexts && texts.length > 0 ? below(most) : 0 }, one);
      const mentions = some(5, () => ({ of: any().id, by: any() }));
      const rewritten = some(3, () => any().id);
      // Of two connections that say the same, either can be the one that returns.
      const connected = new Map(
        notesOf(job).flatMap(({ id, before, after }) => {
          const record = before ?? after;
          if (!record || !('sourceId' in record)) return [];
          return [[id, [record.sourceId, record.targetId].toSorted().join()]];
        }),
      );
      const hasSeveralBetweenTwo = new Set(connected.values()).size < connected.size;
      const inOne = tryOut(() => {
        const all = takeBack(job, { mentions, rewritten });
        return { records: show(), reasons: reasonsOf(all) };
      });
      const stays = [...takeBack(job, { mentions, rewritten, limit })];
      log.push(...show(), ...stays.map((stay) => JSON.stringify(stay)), '');
      const reasons = new Set(stays.map(([{ id }]) => id));
      const where = log.join('\n');
      // Hiding a connection is only seen as work on a restored board as long as the connection is there.
      const isHiding = inOne.reasons.some((reason) =>
        reason.endsWith('changed hiddenRelationshipIds'),
      );
      if (!isHiding && !hasSeveralBetweenTwo) {
        expect({ records: show(), reasons: reasonsOf(stays) }, where).toEqual(inOne);
      }
      const names = new Map<Id, string>();
      for (const collection of COLLECTION_NAMES) {
        for (const record of state()[collection].values()) {
          names.set(record.id, nameOf(record));
          for (const [field, target] of linkFieldsOf(collection)) {
            for (const id of idsIn(record, field)) expect(has(target, id), id + where).toBe(true);
          }
        }
      }
      // What cannot return, because its concept is gone or connected again in the same way, is named.
      for (const [id, name] of his) {
        if (name && (names.has(id) || !reasons.has(id)))
          expect(names.get(id), id + where).toBe(name);
      }
      for (const [id, creator] of createdByAi) {
        if (creator === job && names.has(id)) expect(reasons.has(id), id + where).toBe(true);
      }
      for (const [, { by }] of stays) if (by) expect(names.has(by.id), where).toBe(true);
      for (const { id, reviewCount, lastReviewedAt } of state().questions.values()) {
        const dates = [...state().questionReviews.values()]
          .filter((review) => review.questionId === id)
          .map((review) => review.reviewedAt);
        expect([reviewCount, lastReviewedAt], where).toEqual([
          dates.length,
          dates.toSorted().at(-1) ?? null,
        ]);
      }
      const connections = [...state().relationships.values()];
      for (const one of connections) {
        expect(connections.filter((other) => isSameConnection(one, other)).length, where).toBe(1);
      }
      // Bringing the job back takes away again what he had before, but nothing that he does from now on.
      his.clear();
      return where;
    },
  };
}

it('leaves nothing broken and loses nothing, whatever both have done', () => {
  for (
    let seed = Number(process.env.FROM ?? 0);
    seed < Number(process.env.SEEDS ?? 500);
    seed += 1
  ) {
    const { below, act, undo } = startWatching(seed);
    for (let count = 0; count < 25; count += 1) act('he');
    const before = show();
    const limit = [Infinity, 1, 5][below(3)]!;
    const others = [[], ['he'], ['he', 'other'], ['other']][below(4)]!;
    for (let count = 0; count < 15; count += 1) act(['job', ...others][below(others.length + 1)]!);
    const left = show();
    const where = undo('job', limit, others.length > 0);
    if (others.length === 0) expect(show(), where).toEqual(before);
    if (below(2) === 0) {
      undo('job/undo', limit, false);
      expect(show(), where).toEqual(left);
      continue;
    }
    for (let count = 0; count < 4; count += 1) act(['he', ...others][below(others.length + 1)]!);
    undo('job/undo', limit, true);
    if (others.includes('other')) undo('other', limit, true);
  }
});
