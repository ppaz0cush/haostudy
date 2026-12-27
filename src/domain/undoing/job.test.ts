import { beforeEach, describe, expect, it } from 'vitest';
import {
  ai,
  forgetJobs,
  get,
  has,
  he,
  notesOf,
  startWorking,
  state,
  takeBack,
  undo,
} from '@/data/testing-jobs';
import {
  addConceptToBoard,
  changeRelationshipType,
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
  linkConcepts,
  moveSubpage,
  recordReview,
  removeNodesFromBoard,
  removeReview,
  setDates,
  setRelationshipsHidden,
  updateBoardNodes,
  updateConcepts,
  updateQuestions,
  updateRelationship,
  updateTopic,
  reverseRelationship,
  type CollectionName,
  type Id,
  type Question,
  type Tx,
} from '..';

const concept = (tx: Tx, title: string) => createConcept(tx, { title }).id;
const connect = (tx: Tx, sourceId: Id, targetId: Id, typeId?: Id) =>
  createRelationship(tx, { sourceId, targetId, ...(typeId ? { typeId } : {}) })!.id;
const place = (tx: Tx, boardId: Id, conceptId: Id, x = 0) =>
  addConceptToBoard(tx, boardId, conceptId, { x, y: 0 })!.id;

beforeEach(startWorking);

describe('taking back what a job has created', () => {
  /** A board with four connected concepts, their topic and a kind of connection. */
  const createGraph = (job?: string) =>
    ai((tx) => {
      const topic = createTopic(tx, { name: 'Bộ nhớ đệm 🧠' }).id;
      const kind = createRelationshipType(tx, { name: 'đọc từ' }).id;
      const board = createBoard(tx, { name: 'Caching' }).id;
      const concepts = ['A', 'B', 'C', 'D'].map((title) => {
        const { id } = createConcept(tx, { title, topicIds: [topic] });
        return { id, node: place(tx, board, id) };
      });
      const [a, b, c, d] = concepts as [Placed, Placed, Placed, Placed];
      const connections = [connect(tx, a.id, b.id, kind), connect(tx, c.id, d.id, kind)];
      updateTopic(tx, topic, { fundamentalConceptIds: [a.id] });
      setRelationshipsHidden(tx, board, [connections[1]!], true);
      return { topic, kind, board, a, b, c, d, connections };
    }, job);
  type Placed = { id: Id; node: Id };
  const countOf = () =>
    (['topics', 'concepts', 'boards', 'boardNodes', 'relationships'] as const).map(
      (collection) => state()[collection].size,
    );

  it('deletes all of it, also when the user has only moved things around on the board', () => {
    const { board, a, b, kind } = createGraph();
    he((tx) => {
      updateBoardNodes(tx, board, [
        { id: a.node, x: 400 },
        { id: b.node, x: 80, width: 300, color: 'red' },
      ]);
      setRelationshipsHidden(tx, board, [...state().relationships.keys()], true);
    });
    expect(undo()).toEqual([]);
    expect(countOf()).toEqual([0, 0, 0, 0, 0]);
    expect(has('relationshipTypes', kind)).toBe(false);
  });

  it('leaves exactly what the user needs, and names what needs it', () => {
    const { board, a, b, c, kind } = createGraph();
    const mine = he((tx) => {
      const id = concept(tx, 'Mine');
      place(tx, board, id);
      connect(tx, id, a.id);
      createQuestion(tx, { title: 'Why?', conceptIds: [b.id] });
      return id;
    });
    const mentions = [{ of: c.id, by: { collection: 'concepts' as const, id: mine } }];
    expect(undo('job', { mentions }).toSorted()).toEqual([
      'A: needed by Mine → A',
      'B: needed by Why?',
      'Bộ nhớ đệm 🧠: needed by C',
      'C: needed by Mine',
      'Caching: needed by Mine on Caching',
    ]);
    // The board has only what he has put there, and nothing is hidden that does not exist.
    expect(countOf()).toEqual([1, 4, 1, 1, 1]);
    expect(get('boards', board).hiddenRelationshipIds).toEqual([]);
    expect(has('relationshipTypes', kind)).toBe(false);
  });

  it('leaves what the user has worked on, and what this needs', () => {
    const { a, b, c, d, board, connections } = createGraph();
    he((tx) => {
      updateConcepts(tx, [a.id], { title: 'Cache-Aside', status: 'solid' });
      updateRelationship(tx, connections[1]!, { label: 'khi có dữ liệu' });
    });
    expect(undo('job', { rewritten: [b.id] }).toSorted()).toEqual([
      'B: changed documentId',
      'Bộ nhớ đệm 🧠: needed by B',
      'C → D: changed label',
      'C: needed by C → D',
      'Cache-Aside: changed status title',
      'D: needed by C → D',
      'đọc từ: needed by C → D',
    ]);
    expect([a, b, c, d].every(({ id }) => has('concepts', id))).toBe(true);
    expect(has('boards', board)).toBe(false);
  });

  it('leaves what it has done to his work since only where he has changed it', () => {
    const mine = he((tx) => createBoard(tx, { name: 'Mine' }).id);
    const { node, id } = ai((tx) => {
      const created = concept(tx, 'New');
      return { id: created, node: place(tx, mine, created) };
    });
    he((tx) => updateBoardNodes(tx, mine, [{ id: node, y: 7 }]));
    expect(undo()).toEqual(['New on Mine: changed y', 'New: needed by New on Mine']);
    expect(get('boardNodes', node)).toMatchObject({ conceptId: id, y: 7 });
  });

  it('is not held by what somebody has deleted, or has restored on purpose', () => {
    const { a, b, topic } = createGraph();
    he((tx) => deleteConcepts(tx, [a.id]));
    // The topic has lost a fundamental by that, but nobody has worked on it.
    const lost = get('concepts', b.id);
    ai((tx) => deleteConcepts(tx, [b.id]));
    he((tx) => tx.put('concepts', { ...lost, topicIds: [] }));
    expect(undo()).toEqual(['B: changed']);
    expect(has('topics', topic)).toBe(false);
    expect(countOf()).toEqual([0, 1, 0, 0, 0]);
  });

  it('does not take the consequence of its own deletion for work of the user', () => {
    const page = he((tx) =>
      createSubpage(tx, { name: 'Java', scope: 'concepts', parentId: null })!,
    );
    const id = ai((tx) => createConcept(tx, { title: 'Threads', subpageIds: [page.id] }).id);
    ai((tx) => deleteConcepts(tx, [id]), 'other');
    ai((tx) => deleteSubpage(tx, page.id));
    expect(undo('other')).toEqual([]);
    expect(get('concepts', id)).toMatchObject({ subpageIds: [] });
    // The subpage returns first, and then the concept looks as if somebody had taken it out of it.
    expect(undo('job', { limit: 1 })).toEqual([]);
    expect([has('subpages', page.id), has('concepts', id)]).toEqual([true, false]);
  });

  it.each([Infinity, 1])(
    'gives back what the user has made of it before the AI deleted it',
    (limit) => {
      const id = ai((tx) => concept(tx, 'Draft'));
      ai((tx) => deleteConcepts(tx, [ai((other) => concept(other, 'Gone at once'))]));
      he((tx) => {
        updateConcepts(tx, [id], { title: 'My words' });
        connect(tx, id, concept(tx, 'Mine'));
      });
      ai((tx) => deleteConcepts(tx, [id]));
      expect(undo('job', { limit })).toEqual(['My words: changed title']);
      expect(countOf()).toEqual([0, 2, 0, 0, 1]);
    },
  );
});

describe('taking back what a job has changed', () => {
  it('gives back single fields, and leaves those that were changed since', () => {
    const id = he((tx) => createConcept(tx, { title: 'Cũ', description: 'old' }).id);
    const [mine, theirs] = he((tx) =>
      ['Mine', 'Theirs'].map((name) => createTopic(tx, { name }).id),
    );
    he((tx) => updateConcepts(tx, [id], { topicIds: [mine!] }));
    ai((tx) =>
      updateConcepts(tx, [id], {
        title: 'New',
        description: 'new',
        status: 'solid',
        topicIds: [theirs!],
      }),
    );
    const last = he((tx) => createTopic(tx, { name: 'Last' }).id);
    he((tx) => updateConcepts(tx, [id], { description: 'his', topicIds: [theirs!, last] }));
    expect(undo()).toEqual(['Cũ: changed description']);
    expect(get('concepts', id)).toMatchObject({
      title: 'Cũ',
      description: 'his',
      status: 'new',
      topicIds: [last, mine],
    });
  });

  it('takes ten changes back as one, and those before and after an edit of the user one by one', () => {
    const id = he((tx) => concept(tx, 'First'));
    for (let count = 0; count < 10; count += 1) {
      ai((tx) => updateConcepts(tx, [id], { title: `Try ${count}`, priority: 'high' }));
    }
    expect(notesOf()).toHaveLength(1);
    he((tx) => updateConcepts(tx, [id], { title: 'Mine' }));
    ai((tx) => updateConcepts(tx, [id], { title: 'Again' }));
    expect(undo()).toEqual(['Mine: changed title']);
    expect(get('concepts', id)).toMatchObject({ title: 'Mine', priority: 'medium' });
  });

  it('leaves what another job has changed since, and gives the rest back when that is undone', () => {
    const id = he((tx) => concept(tx, 'A'));
    const created = ai((tx) => {
      updateConcepts(tx, [id], { title: 'B' });
      return concept(tx, 'Created');
    }, 'one');
    ai((tx) => {
      updateConcepts(tx, [id], { title: 'C' });
      connect(tx, id, created);
    }, 'two');
    expect(undo('one')).toEqual(['C: changed title', 'Created: needed by C → Created']);
    expect(undo('two')).toEqual([]);
    expect(get('concepts', id).title).toBe('B');
    expect(undo('one')).toEqual([]);
    expect(get('concepts', id).title).toBe('A');
    expect(has('concepts', created)).toBe(false);
  });

  it('looks a second time only at what has stayed', () => {
    const id = he((tx) => concept(tx, 'A'));
    ai((tx) => updateConcepts(tx, [id], { title: 'B', status: 'solid' }));
    he((tx) => updateConcepts(tx, [id], { title: 'C' }));
    expect(undo()).toEqual(['C: changed title']);
    // By now he wants what the AI had chosen.
    he((tx) => updateConcepts(tx, [id], { title: 'B', status: 'solid' }));
    Object.assign(notesOf()[0]!, { only: ['title'] });
    expect(undo()).toEqual([]);
    expect(get('concepts', id)).toMatchObject({ title: 'A', status: 'solid' });
  });

  it('treats a place as one value, and dates only as something if they were set', () => {
    const { board, nodes, concepts } = he((tx) => {
      const boardId = createBoard(tx, { name: 'Board' }).id;
      const all = ['A', 'B'].map((title) => concept(tx, title));
      return { board: boardId, concepts: all, nodes: all.map((id) => place(tx, boardId, id)) };
    });
    ai((tx) => {
      updateBoardNodes(
        tx,
        board,
        nodes.map((id) => ({ id, x: 500, color: 'red' })),
      );
      setDates(tx, 'concepts', concepts[0]!, { createdAt: '2020-01-01T00:00:00.000Z' });
    });
    he((tx) => updateBoardNodes(tx, board, [{ id: nodes[0]!, y: 90 }]));
    expect(undo()).toEqual(['A on Board: changed x']);
    expect(get('boardNodes', nodes[0]!)).toMatchObject({ x: 500, y: 90, color: null });
    expect(get('boardNodes', nodes[1]!)).toMatchObject({ x: 0, y: 0, color: null });
    expect(get('concepts', concepts[0]!).createdAt > '2025').toBe(true);
  });

  it('never loses a connection that cannot be as it was', () => {
    const { a, b, c, kind, first, second, third } = he((tx) => {
      const [one, two, three] = ['A', 'B', 'C'].map((title) => concept(tx, title)) as [Id, Id, Id];
      const id = createRelationshipType(tx, { name: 'uses' }).id;
      return {
        a: one,
        b: two,
        c: three,
        kind: id,
        first: connect(tx, one, two, id),
        second: connect(tx, two, three, id),
        third: connect(tx, one, three, id),
      };
    });
    const other = ai((tx) => {
      const id = createRelationshipType(tx, { name: 'new' }).id;
      changeRelationshipType(tx, first, id);
      changeRelationshipType(tx, second, id);
      reverseRelationship(tx, third);
      // It says what the first one has said before, but goes as well.
      connect(tx, a, b, kind);
      return id;
    });
    he((tx) => connect(tx, b, c, kind));
    expect(undo()).toEqual(['B → C: changed typeId', 'new: needed by B → C']);
    expect(get('relationships', first).typeId).toBe(kind);
    expect(get('relationships', second).typeId).toBe(other);
    expect(get('relationships', third)).toMatchObject({ sourceId: a, targetId: c });
  });
});

describe('taking back what a job has deleted', () => {
  it('gives back topics, kinds, boards and subpages with everything that was in them', () => {
    const before = he((tx) => {
      const topic = createTopic(tx, { name: 'Redis' }).id;
      const kind = createRelationshipType(tx, { name: 'uses', directed: false }).id;
      const page = createSubpage(tx, { name: 'Java', scope: 'concepts', parentId: null })!.id;
      const inner = createSubpage(tx, { name: 'Luồng', scope: 'concepts', parentId: page })!.id;
      const [a, b] = ['A', 'B'].map(
        (title) => createConcept(tx, { title, topicIds: [topic], subpageIds: [inner] }).id,
      ) as [Id, Id];
      updateTopic(tx, topic, { fundamentalConceptIds: [b, a] });
      const board = createBoard(tx, { name: 'Board' }).id;
      const connection = connect(tx, a, b, kind);
      setRelationshipsHidden(tx, board, [connection], true);
      const question = createQuestion(tx, { title: 'Why?', conceptIds: [a], topicIds: [topic] }).id;
      return { topic, kind, page, a, b, board, connection, question, node: place(tx, board, a, 9) };
    });
    const all = structuredClone(state());
    he((tx) => recordReview(tx, before.question, 4));
    const withReview = structuredClone(state());
    ai((tx) => {
      deleteTopic(tx, before.topic);
      deleteRelationshipType(tx, before.kind);
      deleteSubpage(tx, before.page);
      deleteConcepts(tx, [before.a]);
      deleteBoard(tx, before.board);
      deleteQuestions(tx, [before.question]);
    });
    expect(state().topics.size + state().questions.size + state().subpages.size).toBe(0);
    he((tx) => updateConcepts(tx, [before.b], { title: 'Mine' }));
    expect(undo()).toEqual([]);
    expect(get('concepts', before.b).title).toBe('Mine');
    he((tx) => updateConcepts(tx, [before.b], { title: 'B' }));
    for (const collection of Object.keys(all) as CollectionName[]) {
      const [had, now] = [withReview[collection], state()[collection]].map((records) =>
        [...records.values()]
          .map((record) => ({ ...record, updatedAt: '' }))
          .toSorted((a, b) => a.id.localeCompare(b.id)),
      );
      expect(now).toEqual(had);
    }
  });

  it('says when a label of the user cannot return because the two are connected again', () => {
    const [a, b] = he((tx): [Id, Id] => [concept(tx, 'A'), concept(tx, 'B')]);
    const first = he((tx) => connect(tx, a, b));
    he((tx) => updateRelationship(tx, first, { label: 'khi hết hạn ⏳' }));
    ai((tx) => deleteRelationships(tx, [first]));
    const second = he((tx) => connect(tx, b, a));
    expect([...takeBack().values()]).toEqual([{ because: 'changed', fields: ['label'] }]);
    he((tx) => deleteRelationships(tx, [second]));
    expect(undo()).toEqual([]);
    expect(get('relationships', first).label).toBe('khi hết hạn ⏳');
  });

  describe('something that was deleted and put back', () => {
    const remove = (tx: Tx) => deleteQuestions(tx, [question]);
    const putBack = (title: string) => (tx: Tx) => tx.put('questions', { ...had, title });
    let question: Id;
    let had: Question;
    beforeEach(() => {
      question = he((tx) => createQuestion(tx, { title: 'Vì sao? ⏳' }).id);
      had = get('questions', question);
    });

    it('stays deleted when the user has deleted it at last', () => {
      ai(remove);
      he(putBack('Của tôi'));
      he(remove);
      ai(putBack('Của tôi'));
      he(remove);
      expect(undo()).toEqual([]);
      expect(has('questions', question)).toBe(false);
    });

    it('is as before when the job has put it back and changed it', () => {
      ai(remove);
      ai(putBack(had.title));
      ai((tx) => updateQuestions(tx, [question], { title: 'AI' }));
      expect(undo()).toEqual([]);
      expect(get('questions', question).title).toBe('Vì sao? ⏳');
    });

    it('is named when the job has changed it before the user has put it back', () => {
      ai((tx) => updateQuestions(tx, [question], { title: 'AI' }));
      ai(remove);
      he(putBack('AI'));
      expect(undo()).toEqual(['AI: changed title']);
    });

    it('is named when the job has put back what somebody else had deleted, and others have gone on', () => {
      ai((tx) => updateQuestions(tx, [question], { priority: 'high' }));
      he(remove);
      ai(putBack(had.title));
      he((tx) => updateQuestions(tx, [question], { title: 'Của tôi' }));
      ai(remove);
      expect(undo()).toEqual(['Của tôi: changed']);
    });
  });

  it('gives back what the user had put there again himself, not what was there before', () => {
    const { board, a, b } = he((tx) => {
      const [one, two] = ['A', 'B'].map((title) => concept(tx, title)) as [Id, Id];
      return { board: createBoard(tx, { name: 'Board' }).id, a: one, b: two };
    });
    const [first, second] = [3, 70].map((x) => {
      const [node, connection] = he((tx): [Id, Id] => [place(tx, board, a, x), connect(tx, a, b)]);
      he((tx) => updateRelationship(tx, connection, { label: `${x}` }));
      ai((tx) => {
        removeNodesFromBoard(tx, board, [node]);
        deleteRelationships(tx, [connection]);
      });
      return connection;
    }) as [Id, Id];
    expect(undo()).toEqual(['something deleted: changed label']);
    expect([...state().boardNodes.values()].map(({ x }) => x)).toEqual([70]);
    expect([has('relationships', first), has('relationships', second)]).toEqual([false, true]);
  });

  it('does not lose anything when it returns bit by bit', () => {
    const before = he((tx) => {
      const topic = createTopic(tx, { name: 'Redis' }).id;
      const page = createSubpage(tx, { name: 'Java', scope: 'concepts', parentId: null })!.id;
      const inner = createSubpage(tx, { name: 'Luồng', scope: 'concepts', parentId: page })!.id;
      const [a, b] = ['A', 'B'].map(
        (title) => createConcept(tx, { title, topicIds: [topic], subpageIds: [inner] }).id,
      ) as [Id, Id];
      updateTopic(tx, topic, { fundamentalConceptIds: [b, a] });
      const board = createBoard(tx, { name: 'Board' }).id;
      place(tx, board, a, 9);
      place(tx, board, b, 90);
      connect(tx, a, b);
      return { topic, page, inner, a, b, board };
    });
    const all = structuredClone(state());
    ai((tx) => {
      moveSubpage(tx, before.inner, null);
      createSubpage(tx, { name: 'New', scope: 'concepts', parentId: before.inner });
      deleteConcepts(tx, [before.b]);
      deleteTopic(tx, before.topic);
      deleteConcepts(tx, [before.a]);
      const { id } = createConcept(tx, { title: 'A', subpageIds: [before.inner] });
      place(tx, before.board, id, 500);
    });
    expect(undo('job', { limit: 1 })).toEqual([]);
    for (const collection of Object.keys(all) as CollectionName[]) {
      const [had, now] = [all[collection], state()[collection]].map((records) =>
        [...records.values()]
          .map((record) => ({ ...record, updatedAt: '' }))
          .toSorted((x, y) => x.id.localeCompare(y.id)),
      );
      expect(now).toEqual(had);
    }
  });

  it('completes bit by bit what others have worked on in between, without what the job had added', () => {
    const { topic, a, b, c } = he((tx) => {
      const [one, two, three] = ['A', 'B', 'C'].map((title) => concept(tx, title)) as [Id, Id, Id];
      const { id } = createTopic(tx, { name: 'Redis', fundamentalConceptIds: [one] });
      return { topic: id, a: one, b: two, c: three };
    });
    const change = (patch: Parameters<typeof updateTopic>[2]) => (tx: Tx) =>
      updateTopic(tx, topic, patch);
    ai(change({ fundamentalConceptIds: [a, b] }));
    he(change({ fundamentalConceptIds: [a, b, c] }));
    ai((tx) => deleteConcepts(tx, [a, b, c]));
    he(change({ name: 'Bộ nhớ đệm 🧠' }));
    ai((tx) => deleteTopic(tx, topic));
    expect(undo('job', { limit: 1 })).toEqual([]);
    expect(get('topics', topic)).toMatchObject({
      name: 'Bộ nhớ đệm 🧠',
      fundamentalConceptIds: [a, c],
    });
  });

  it('brings a connection back bit by bit where another one was of the same kind before', () => {
    const { a, b, uses, first } = he((tx) => {
      const [one, two] = [concept(tx, 'A'), concept(tx, 'B')];
      const kind = createRelationshipType(tx, { name: 'dùng' }).id;
      return { a: one, b: two, uses: kind, first: connect(tx, one, two) };
    });
    const second = ai((tx) => {
      changeRelationshipType(tx, first, uses);
      return connect(tx, a, b);
    });
    expect(undo()).toEqual([]);
    expect(has('relationships', second)).toBe(false);
    expect(undo('job/undo', { limit: 1 })).toEqual([]);
    expect(get('relationships', first).typeId).toBe(uses);
    expect(has('relationships', second)).toBe(true);
  });

  it('puts back every link that it has removed from what others have restored', () => {
    const { java, redis, a } = he((tx) => {
      const [one, two] = ['Java', 'Redis'].map((name) => createTopic(tx, { name }).id) as [Id, Id];
      return { java: one, redis: two, a: createConcept(tx, { title: 'A', topicIds: [one, two] }) };
    });
    ai((tx) => deleteConcepts(tx, [a.id]));
    he((tx) => tx.put('concepts', a));
    ai((tx) => updateConcepts(tx, [a.id], { topicIds: [java] }));
    ai((tx) => deleteTopic(tx, java));
    expect(undo()).toEqual([]);
    expect(get('concepts', a.id).topicIds).toEqual([java, redis]);
  });

  it('does not repeat what is there again, and says what has lost its place', () => {
    const { a, board, connection, node } = he((tx) => {
      const [one, two] = ['A', 'B'].map((title) => concept(tx, title)) as [Id, Id];
      const id = createBoard(tx, { name: 'Board' }).id;
      place(tx, id, two);
      return { a: one, board: id, connection: connect(tx, one, two), node: place(tx, id, one, 3) };
    });
    const [, b] = [...state().concepts.keys()] as [Id, Id];
    ai((tx) => {
      deleteRelationships(tx, [connection]);
      removeNodesFromBoard(tx, board, [node]);
      // An AI often puts back in another way what it has removed. This goes, and does not prevent the old one.
      connect(tx, a, b);
      place(tx, board, a, 800);
    });
    const undone = () => [state().relationships.size, state().boardNodes.size];
    expect(undo()).toEqual([]);
    expect([has('relationships', connection), get('boardNodes', node).x]).toEqual([true, 3]);
    expect(undone()).toEqual([1, 2]);

    forgetJobs();
    ai((tx) => {
      deleteRelationships(tx, [connection]);
      removeNodesFromBoard(tx, board, [node]);
    });
    const mine = he((tx) => [connect(tx, b, a), place(tx, board, a, 70)]);
    expect(undo()).toEqual([]);
    expect([has('relationships', mine[0]!), has('boardNodes', mine[1]!)]).toEqual([true, true]);
    expect(undone()).toEqual([1, 2]);

    forgetJobs();
    ai((tx) => removeNodesFromBoard(tx, board, [mine[1]!]));
    he((tx) => deleteBoard(tx, board));
    expect(undo()).toEqual(['something deleted: deleted']);
  });
});

describe('taking back practice', () => {
  const ask = () => he((tx) => createQuestion(tx, { title: 'Vì sao?' }).id);
  const practice = (id: Id) => {
    const { confidence, reviewCount, lastReviewedAt } = get('questions', id);
    const reviews = [...state().questionReviews.values()];
    expect(lastReviewedAt).toBe(
      reviews
        .map((one) => one.reviewedAt)
        .toSorted()
        .at(-1) ?? null,
    );
    expect(reviewCount).toBe(reviews.length);
    return [confidence, ...reviews.map((one) => `${one.previousConfidence}→${one.confidence}`)];
  };

  it('removes a review as if it had never been made, but not what the user has practiced', () => {
    const id = ask();
    he((tx) => recordReview(tx, id, 2));
    ai((tx) => recordReview(tx, id, 5));
    he((tx) => recordReview(tx, id, 3));
    expect(practice(id)).toEqual([3, 'null→2', '2→5', '5→3']);
    expect(undo()).toEqual([]);
    expect(practice(id)).toEqual([3, 'null→2', '2→3']);
  });

  it('gives back the confidence from before, however the AI has changed it', () => {
    const id = ask();
    he((tx) => recordReview(tx, id, 3));
    ai((tx) => updateQuestions(tx, [id], { confidence: 5 }));
    ai((tx) => recordReview(tx, id, 3));
    ai((tx) => updateQuestions(tx, [id], { title: 'Tại sao?' }));
    expect(undo()).toEqual([]);
    expect([get('questions', id).title, ...practice(id)]).toEqual(['Vì sao?', 3, 'null→3']);

    forgetJobs();
    ai((tx) => updateQuestions(tx, [id], { confidence: 5 }));
    he((tx) => updateQuestions(tx, [id], { confidence: 4 }));
    expect(undo()).toEqual(['Vì sao?: changed confidence']);
    expect(practice(id)).toEqual([4, 'null→3']);
  });

  it('gives back deleted and corrected reviews', () => {
    const id = ask();
    const [first, second] = ([2, 4] as const).map((rating) =>
      he((tx) => recordReview(tx, id, rating)!),
    );
    ai((tx) => {
      removeReview(tx, second!);
      correctReview(tx, first!, 1);
    });
    expect(practice(id)).toEqual([1, 'null→1']);
    expect(undo()).toEqual([]);
    expect(practice(id)).toEqual([4, 'null→2', '2→4']);
  });

  it('keeps a question of the AI that the user has practiced', () => {
    const id = ai((tx) => createQuestion(tx, { title: 'New' }).id);
    ai((tx) => recordReview(tx, id, 5));
    he((tx) => recordReview(tx, id, 1));
    expect(undo()).toEqual(['New: changed confidence']);
    expect(practice(id)).toEqual([1, 'null→1']);

    forgetJobs();
    const other = ai((tx) => createQuestion(tx, { title: 'Other' }).id);
    const review = he((tx) => recordReview(tx, other, 4)!);
    ai((tx) => removeReview(tx, review));
    he((tx) => updateQuestions(tx, [other], { note: 'Mine' }));
    expect(undo('job', { limit: 1 })).toEqual(['Other: changed note confidence']);
    expect(get('questions', other)).toMatchObject({ confidence: 4, reviewCount: 1 });
  });

  it('does not confuse the topics that a question got from its concepts', () => {
    const id = ask();
    const other = he((tx) => createTopic(tx, { name: 'Topic' }).id);
    const about = he((tx) => createConcept(tx, { title: 'A', topicIds: [other] }).id);
    ai((tx) => linkConcepts(tx, id, [about]));
    expect(get('questions', id).topicIds).toEqual([other]);
    expect(undo()).toEqual([]);
    expect(get('questions', id)).toMatchObject({ topicIds: [], conceptIds: [] });
  });
});
