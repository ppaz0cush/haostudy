import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  changeRelationshipType,
  correctPracticedAt,
  correctResult,
  createChoice,
  createConcept,
  createField,
  createFolder,
  createRelationship,
  createRelationshipType,
  createTableView,
  createTopic,
  deleteConcepts,
  deleteField,
  deleteFolder,
  deleteRelationships,
  deleteRelationshipType,
  deleteTopic,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  markdownToBlocks,
  moveTableView,
  recordResult,
  setDates,
  setValue,
  STARTING_RECORDS,
  takeBackResult,
  updateConcepts,
  updateRelationship,
  updateTableView,
  type Concept,
  type Id,
  type Rating,
  type Tx,
} from '@/domain';
import { replaceEntities, useEntities } from './entity-store';
import { useLeads } from './leads';
import { emptySnapshot } from './snapshot';
import { addConcept } from './testing';
import {
  changeText,
  clearHistory,
  historyTurns,
  redo,
  takeTurn,
  transact,
  undo,
  undoHandle,
} from './transactions';
import { createDocument, getCachedDocument, saveDocument } from './documents';

const state = () => useEntities.getState();
const concept = (id: Id) => state().concepts.get(id);
const lines = () => [...state().relationships.values()];
const rename = (id: Id, title: string) =>
  transact({ label: 'Rename' }, (tx) => updateConcepts(tx, [id], { title }));
/** Runs a step and returns the "Undo" of its message, which can be used after later steps. */
function step(operation: (tx: Tx) => unknown) {
  transact({ label: 'Step' }, operation);
  return undoHandle();
}
/** As another tab or computer does it, which is no step here. */
const elsewhere = (operation: (tx: Tx) => unknown) =>
  transact({ label: 'Elsewhere', undoable: false }, operation);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const { relationshipTypes, fields, choices } = STARTING_RECORDS.tech;
  replaceEntities(
    emptySnapshot({
      relationshipTypes: [...relationshipTypes],
      fields: [...fields],
      choices: [...choices],
    }).collections,
  );
  useLeads.setState({ texts: new Map(), drawings: new Map(), position: null });
  clearHistory();
});
afterEach(() => void vi.useRealTimers());

describe('a step', () => {
  it('changes the screen once, and nothing at all when it fails in the middle', () => {
    let updates = 0;
    const stop = useEntities.subscribe(() => updates++);
    const redis = addConcept('Redis');
    saveDocument('doc_1', markdownToBlocks('Before'));
    expect(() =>
      transact({ label: 'Broken' }, (tx, contents) => {
        createConcept(tx, { title: 'A' });
        updateConcepts(tx, [redis.id], { missed: 'x' });
        contents.write('doc_1', () => markdownToBlocks('After'));
        throw new Error('stop');
      }),
    ).toThrow('stop');
    stop();
    expect(updates).toBe(1);
    expect([...state().concepts.values()]).toEqual([redis]);
    expect(getCachedDocument('doc_1')?.plainText).toBe('Before');
  });

  it('brings back a deleted concept with its lines and results, and takes them away again', () => {
    const [redis, lua] = [addConcept('Redis'), addConcept('Lua')];
    step((tx) => createRelationship(tx, { sourceId: redis.id, targetId: lua.id, note: 'ghi chú' }));
    step((tx) => recordResult(tx, redis.id, 'good'));
    const before = state();
    transact({ label: 'Delete' }, (tx) => deleteConcepts(tx, [redis.id]));
    expect([lines(), state().practiceResults.size]).toEqual([[], 0]);
    expect(undo()).toEqual({ label: 'Delete', done: true });
    expect([concept(redis.id), lines(), [...state().practiceResults.values()]]).toEqual([
      before.concepts.get(redis.id),
      [...before.relationships.values()],
      [...before.practiceResults.values()],
    ]);
    redo();
    expect([concept(redis.id), lines()]).toEqual([undefined, []]);
  });

  it('can be taken back from its message after others, which stay', () => {
    const redis = addConcept('Redis');
    const undoFirst = step((tx) => updateConcepts(tx, [redis.id], { missed: 'TTL' }));
    rename(redis.id, 'Redis 8');
    expect(undoFirst()?.done).toBe(true);
    expect(concept(redis.id)).toMatchObject({ title: 'Redis 8', missed: '' });
    expect(undoFirst()).toBeNull();
    undo();
    expect(concept(redis.id)?.title).toBe('Redis');
  });

  it('leaves alone what was edited since, and cannot be done again then', () => {
    const redis = addConcept('Redis');
    const undoFirst = step((tx) => updateConcepts(tx, [redis.id], { title: 'Here' }));
    elsewhere((tx) => updateConcepts(tx, [redis.id], { title: 'There' }));
    expect(undoFirst()?.done).toBe(false);
    expect(undo()).toEqual({ label: 'Step', done: false });
    expect(redo()).toBeNull();
    expect(concept(redis.id)?.title).toBe('There');
  });

  it('keeps what was added to a list after it', () => {
    const [a, b, c] = step2Topics();
    const redis = addConcept('Redis', { topicIds: [a, b] });
    const undoRemoval = step((tx) => updateConcepts(tx, [redis.id], { topicIds: [b] }));
    step((tx) => updateConcepts(tx, [redis.id], { topicIds: [b, c] }));
    undoRemoval();
    expect(concept(redis.id)?.topicIds).toEqual([b, c, a]);
  });
  const step2Topics = () =>
    transact({ label: 'Topics' }, (tx) =>
      (['A', 'B', 'C'] as const).map((name) => createTopic(tx, { name }).id),
    ) as [Id, Id, Id];

  it('is none when nothing but dates would be different, and its message takes nothing else back', () => {
    const redis = addConcept('Redis');
    rename(redis.id, 'Redis 8');
    vi.advanceTimersByTime(60_000);
    const undoNothing = step((tx) => updateConcepts(tx, [redis.id], { title: 'Redis 8' }));
    expect(undoNothing()).toBeNull();
    expect(undo()).toEqual({ label: 'Rename', done: true });
  });

  it('brings back the dates from before they were set by hand, unless edited since', () => {
    const created = addConcept('Redis');
    const chosen = { createdAt: '2020-01-01T00:00:00.000Z', updatedAt: '2020-02-01T00:00:00.000Z' };
    const setByHand = () => {
      transact({ label: 'Dates', restoresDates: true }, (tx) =>
        setDates(tx, 'concepts', created.id, chosen),
      );
      return undoHandle();
    };
    setByHand();
    undo();
    const { createdAt, updatedAt } = created;
    expect(concept(created.id)).toMatchObject({ createdAt, updatedAt });
    // For the storage this is a new change, whatever the dates say.
    expect(concept(created.id)?.datesSetAt).not.toBeNull();
    redo();
    expect(concept(created.id)).toMatchObject(chosen);

    const undoDates = setByHand();
    rename(created.id, 'Edited');
    const edited = concept(created.id)!;
    undoDates();
    expect(concept(created.id)?.updatedAt).toBe(edited.updatedAt);
  });
});

describe('typing', () => {
  const type = (id: Id, missed: string) =>
    transact({ label: 'Edit', mergeKey: 'missed' }, (tx) => updateConcepts(tx, [id], { missed }));

  it('is one step until there is a pause, however long it lasts', () => {
    const { id } = addConcept('Redis');
    for (const missed of ['T', 'TT', 'TTL', 'TTL 🕐']) {
      vi.advanceTimersByTime(800);
      type(id, missed);
    }
    vi.advanceTimersByTime(60_000);
    type(id, 'TTL 🕐 và LRU');
    undo();
    expect(concept(id)?.missed).toBe('TTL 🕐');
    undo();
    expect(concept(id)?.missed).toBe('');
  });

  it('does not go on over something that has happened in between, here or elsewhere', () => {
    const [a, b] = [addConcept('A'), addConcept('B')];
    type(a.id, 'First');
    elsewhere((tx) => updateConcepts(tx, [a.id], { documentId: 'doc_1' }));
    type(a.id, 'Second');
    step((tx) => deleteConcepts(tx, [b.id]));
    type(a.id, 'Third');
    for (const missed of ['Second', 'Second', 'First', '']) {
      undo();
      expect(concept(a.id)).toMatchObject({ missed, documentId: 'doc_1' });
    }
    expect(concept(b.id)?.title).toBe('B');
  });
});

it('what is not stored, such as hiding while exploring, has its place among the steps', () => {
  addConcept('A');
  const hidden = takeTurn();
  expect(historyTurns().undo).toBeLessThan(hidden);
  addConcept('B');
  expect(historyTurns().undo).toBeGreaterThan(hidden);
  undo();
  expect(historyTurns().redo).toBeGreaterThan(historyTurns().undo);
  addConcept('C');
  expect(historyTurns().redo).toBe(0);
});

describe('undoing that something was made', () => {
  const made = (id: Id) =>
    Object.values(state()).some((records) => (records as ReadonlyMap<Id, unknown>).has(id));
  const conceptThen = (use: (tx: Tx, id: Id) => unknown) => ({
    create: (tx: Tx) => createConcept(tx, { title: 'New' }).id,
    use,
  });
  it.each<[string, { create: (tx: Tx) => Id; use: (tx: Tx, id: Id) => unknown }]>([
    [
      'a concept with a line',
      conceptThen((tx, sourceId) =>
        createRelationship(tx, { sourceId, targetId: createConcept(tx, { title: 'B' }).id }),
      ),
    ],
    ['a concept that was practiced', conceptThen((tx, id) => recordResult(tx, id, 'good'))],
    [
      'a concept with a value in a field',
      conceptThen((tx, id) => {
        const field = createField(tx, { name: 'Source', holds: 'text' });
        setValue(tx, [id], field.id, 'https://kafka.apache.org');
      }),
    ],
    [
      'the topic of a concept',
      {
        create: (tx) => createTopic(tx, { name: 'New' }).id,
        use: (tx, id) => createConcept(tx, { title: 'A', topicIds: [id] }),
      },
    ],
    [
      'the topic above another one',
      {
        create: (tx) => createTopic(tx, { name: 'New' }).id,
        use: (tx, parentId) => createTopic(tx, { name: 'Below', parentId }),
      },
    ],
    [
      'a folder in which there is a table view',
      {
        create: (tx) => createFolder(tx, { name: 'New' })!.id,
        use: (tx, folderId) => createTableView(tx, { folderId, name: 'Hard ones' }),
      },
    ],
    [
      'the kind that a line has',
      {
        create: (tx) => createRelationshipType(tx, { name: 'New' }).id,
        use: (tx, typeId) => {
          const [sourceId, targetId] = ['A', 'B'].map((title) => createConcept(tx, { title }).id);
          createRelationship(tx, { sourceId: sourceId!, targetId: targetId!, typeId });
        },
      },
    ],
    [
      'the type of a concept',
      {
        create: (tx) => createChoice(tx, { fieldId: 'fld_type', name: 'paper' })!.id,
        use: (tx, typeId) => createConcept(tx, { title: 'A', typeId }),
      },
    ],
    [
      'a field in which a concept has a value',
      {
        create: (tx) => createField(tx, { name: 'Pages', holds: 'number' }).id,
        use: (tx, field) => setValue(tx, [createConcept(tx, { title: 'A' }).id], field, 320),
      },
    ],
  ])('keeps %s, until that is undone as well', (_, { create, use }) => {
    const id = transact({ label: 'Create' }, create);
    const undoCreate = undoHandle();
    vi.advanceTimersByTime(60_000);
    step((tx) => use(tx, id));
    const before = state();
    expect(undoCreate()).toEqual({ label: 'Create', done: false });
    expect(state()).toEqual(before);
    undo();
    expect(undo()).toEqual({ label: 'Create', done: true });
    expect(made(id)).toBe(false);
  });

  it('keeps a concept about which something was written since', () => {
    const { id } = addConcept('New');
    const undoCreate = undoHandle();
    const documentId = createDocument(id, markdownToBlocks('Một trang về Redis'));
    elsewhere((tx) => updateConcepts(tx, [id], { documentId }));
    expect(undoCreate()?.done).toBe(false);
    expect(undo()?.done).toBe(false);
    expect(concept(id)?.documentId).toBe(documentId);
  });

  it('keeps a concept to which a link or a node leads by now', () => {
    const page = addConcept('Page', { documentId: 'doc_page' });
    for (const way of ['link', 'node'] as const) {
      const { id } = addConcept('New');
      const undoCreate = undoHandle();
      const [conceptIds, drawingIds] = way === 'link' ? [[id], []] : [[], ['drw_1']];
      useLeads.setState({
        texts: new Map([['doc_page', { conceptIds, drawingIds }]]),
        drawings: new Map([['drw_1', { conceptIds: [id], format: 'graph' }]]),
      });
      expect(undoCreate()?.done, way).toBe(false);
      useLeads.setState({ texts: new Map(), drawings: new Map() });
      expect(undoCreate()?.done, way).toBe(true);
    }
    expect([...state().concepts.keys()]).toEqual([page.id]);
  });

  it('works for everything that was made one after the other', () => {
    const topic = transact({ label: 'Topic' }, (tx) => createTopic(tx, { name: 'Redis' }));
    const { id } = addConcept('New');
    rename(id, 'Lua');
    step((tx) => updateConcepts(tx, [id], { topicIds: [topic.id] }));
    expect([undo(), undo(), undo(), undo()].map((result) => result?.done)).toEqual(
      Array.from({ length: 4 }, () => true),
    );
    expect([state().concepts.size, state().topics.size]).toEqual([0, 0]);
    for (let count = 0; count < 4; count++) redo();
    expect(concept(id)).toMatchObject({ title: 'Lua', topicIds: [topic.id] });
  });
});

describe('a line', () => {
  let a: Concept;
  let b: Concept;
  beforeEach(() => {
    [a, b] = [addConcept('A'), addConcept('B')];
    clearHistory();
  });
  const connect = (typeId?: Id) => (tx: Tx) =>
    createRelationship(tx, { sourceId: a.id, targetId: b.id, typeId })!;

  it('does not return when its concept is gone, nor beside one that was drawn again', () => {
    const { id } = transact({ label: 'Connect' }, connect());
    const undoDisconnect = step((tx) => deleteRelationships(tx, [id]));
    const again = transact({ label: 'Connect' }, connect());
    expect(undoDisconnect()?.done).toBe(false);
    expect(lines()).toEqual([again]);
    const undoAgain = step((tx) => deleteRelationships(tx, [again.id]));
    step((tx) => deleteConcepts(tx, [a.id]));
    expect(undoAgain()?.done).toBe(false);
    expect(lines()).toEqual([]);
  });

  it('gets the general kind when its own was deleted meanwhile, and keeps his words', () => {
    const { id } = transact({ label: 'Connect' }, connect('rlt_uses'));
    step((tx) => updateRelationship(tx, id, { label: 'để lưu tạm', note: 'TTL!' }));
    const undoDisconnect = step((tx) => deleteRelationships(tx, [id]));
    step((tx) => deleteRelationshipType(tx, 'rlt_uses'));
    expect(undoDisconnect()?.done).toBe(true);
    expect(lines()).toMatchObject([
      { id, typeId: FALLBACK_RELATIONSHIP_TYPE_ID, label: 'để lưu tạm', note: 'TTL!' },
    ]);
  });

  it('keeps its kind when the two are connected with the former one again', () => {
    const { id } = transact({ label: 'Connect' }, connect('rlt_uses'));
    const undoKind = step((tx) => changeRelationshipType(tx, id, 'rlt_part-of'));
    transact({ label: 'Connect' }, connect('rlt_uses'));
    expect(undoKind()?.done).toBe(false);
    expect(
      lines()
        .map(({ typeId }) => typeId)
        .toSorted(),
    ).toEqual(['rlt_part-of', 'rlt_uses']);
  });

  it('gets its words back even if two tabs have drawn it twice', () => {
    const { id } = transact({ label: 'Connect' }, connect());
    step((tx) => tx.put('relationships', { ...tx.get('relationships', id)!, id: 'rel_twin' }));
    const undoLabel = step((tx) => updateRelationship(tx, id, { label: 'as a cache' }));
    expect(undoLabel()?.done).toBe(true);
    expect(lines().map(({ label }) => label)).toEqual(['', '']);
  });
});

describe('a record that returns', () => {
  it('does not refer to anything that was deleted in the meantime, and its views stay with it', () => {
    const { topic, type, folder } = transact({ label: 'Add' }, (tx) => ({
      topic: createTopic(tx, { name: 'Deleted later' }),
      type: createChoice(tx, { fieldId: 'fld_type', name: 'paper' })!,
      folder: createFolder(tx, { name: 'Interview' })!,
    }));
    const view = transact({ label: 'Add' }, (tx) =>
      createTableView(tx, { folderId: folder.id, name: 'Hard ones' })!,
    );
    const { id } = addConcept('C', { topicIds: [topic.id], typeId: type.id });
    const undoDeletion = step((tx) => {
      deleteFolder(tx, folder.id);
      deleteConcepts(tx, [id]);
    });
    step((tx) => {
      deleteTopic(tx, topic.id);
      tx.remove('choices', type.id);
    });
    expect(undoDeletion()?.done).toBe(true);
    expect(concept(id)).toMatchObject({ topicIds: [], typeId: null });
    expect(state().tableViews.get(view.id)).toEqual(view);
  });

  it('stays where it is when it cannot go back to where it was', () => {
    const [from, to] = transact({ label: 'Add' }, (tx) =>
      (['From', 'To'] as const).map((name) => createFolder(tx, { name })!),
    );
    const view = transact({ label: 'Add' }, (tx) =>
      createTableView(tx, { folderId: from!.id, name: 'Khó 🔥' }),
    )!;
    const undoMove = step((tx) => {
      moveTableView(tx, view.id, to!.id);
      updateTableView(tx, view.id, { name: 'Moved' });
    });
    elsewhere((tx) => deleteFolder(tx, from!.id));
    undoMove();
    expect(state().tableViews.get(view.id)).toMatchObject({ folderId: to!.id, name: 'Khó 🔥' });
  });

  it('has the values again that it had in a field that was deleted', () => {
    const field = transact({ label: 'Add' }, (tx) =>
      createField(tx, { name: 'Company', holds: 'choices', isMultiple: true }),
    );
    const choice = transact({ label: 'Add' }, (tx) =>
      createChoice(tx, { fieldId: field.id, name: 'Grab 🚕' })!,
    );
    const { id } = addConcept('C');
    step((tx) => setValue(tx, [id], field.id, [choice.id]));
    const before = concept(id);
    step((tx) => deleteField(tx, field.id));
    expect(undo()?.done).toBe(true);
    expect([concept(id), state().choices.get(choice.id)]).toEqual([before, choice]);
  });
});

describe('a result of practice', () => {
  let id: Id;
  beforeEach(() => void ({ id } = addConcept('Why?')));
  const rate = (rating: Rating): Id => {
    vi.advanceTimersByTime(60_000);
    return transact({ label: 'Rate' }, (tx) => recordResult(tx, id, rating))!;
  };
  /** What each of them says, and what the concept had before it. */
  const results = () =>
    [...state().practiceResults.values()]
      .toSorted((one, other) => one.practicedAt.localeCompare(other.practicedAt))
      .map(({ previousRating, rating }) => [previousRating, rating]);

  it('is taken back with its concept as it was, although another tab took back the one before', () => {
    const first = rate('no');
    rate('good');
    elsewhere((tx) => takeBackResult(tx, first));
    expect(undo()?.done).toBe(true);
    expect(concept(id)).toMatchObject({ lastResult: null, practicedAt: null, practiceCount: 0 });
  });

  it('goes back when its correction is undone, and the one after it knows', () => {
    const first = rate('no');
    const undoCorrection = step((tx) => correctResult(tx, first, 'good'));
    rate('partly');
    expect(results()).toEqual([
      [null, 'good'],
      ['good', 'partly'],
    ]);
    undoCorrection();
    expect(results()).toEqual([
      [null, 'no'],
      ['no', 'partly'],
    ]);
    expect(concept(id)?.lastResult).toBe('partly');
  });

  it('does not overtake a later one when its corrected date goes back', () => {
    const only = rate('no');
    const undoDate = step((tx) => correctPracticedAt(tx, only, '2026-06-01T00:00:00.000Z'));
    elsewhere((tx) => {
      const other = {
        ...tx.get('practiceResults', only)!,
        id: 'res_other',
        rating: 'good' as const,
      };
      tx.put('practiceResults', { ...other, practicedAt: '2026-07-01T00:00:00.000Z' });
    });
    undoDate();
    expect(state().practiceResults.get(only)?.practicedAt).toBe('2026-06-01T00:00:00.000Z');
  });
});

describe('a text that is changed from outside of its editor', () => {
  it('goes back, and what was written into it since stays', () => {
    saveDocument('doc_1', markdownToBlocks('Một\n\nHai'));
    changeText('Point to a concept', 'doc_1', (blocks) =>
      blocks.map((block, index) =>
        index === 0
          ? { ...block, content: [{ type: 'text', text: 'Changed', styles: {} }] }
          : block,
      ),
    );
    const { blocks } = getCachedDocument('doc_1')!;
    saveDocument('doc_1', [...blocks, ...markdownToBlocks('Viết sau đó', 'later')]);
    expect(undo()).toEqual({ label: 'Point to a concept', done: true });
    expect(getCachedDocument('doc_1')?.plainText).toBe('Một\nHai\nViết sau đó');
    expect(redo()?.done).toBe(true);
    expect(getCachedDocument('doc_1')?.plainText).toBe('Changed\nHai\nViết sau đó');
  });

  it('goes back together with what was made for it, or not at all', () => {
    saveDocument('doc_1', markdownToBlocks('Redis'));
    const { id } = transact({ label: 'Make a concept' }, (tx, contents) => {
      const made = createConcept(tx, { title: 'Redis', documentId: 'doc_new' });
      contents.addText({ id: 'doc_new', blocks: markdownToBlocks('The note', 'n') });
      contents.write('doc_1', () => markdownToBlocks(`[Redis](/concepts/${made.id})`));
      return made;
    });
    const now = getCachedDocument('doc_new')!;
    saveDocument('doc_new', [...now.blocks, ...markdownToBlocks('More about it', 'm')]);
    expect(undo()?.done).toBe(false);
    expect(concept(id)?.title).toBe('Redis');
    expect(getCachedDocument('doc_1')?.blocks[0]?.content).toMatchObject([{ type: 'link' }]);
  });
});
