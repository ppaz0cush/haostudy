import { beforeEach, describe, expect, it } from 'vitest';
import { ai, get, has, he, startWorking, state, undo } from '@/data/testing-jobs';
import {
  changeRelationshipType,
  createConcept,
  createField,
  createFolder,
  createRelationship,
  createRelationshipType,
  createTableView,
  createTopic,
  deleteConcepts,
  deleteFolder,
  deleteRelationships,
  deleteTopic,
  deleteRelationshipType,
  recordResult,
  reverseRelationship,
  setValue,
  takeBackResult,
  updateConcepts,
  updateRelationship,
  updateTopic,
  type Concept,
  type Id,
  type Tx,
} from '..';

/** What `job-random.test.ts` meets too rarely: each of these has once lost something, or said nothing about it. */
beforeEach(startWorking);

const concept = (tx: Tx, title: string) => createConcept(tx, { title }).id;
const concepts = (tx: Tx, ...titles: string[]) =>
  titles.map((title) => concept(tx, title)) as [Id, Id, Id];
const connect = (tx: Tx, sourceId: Id, targetId: Id, typeId?: Id) =>
  createRelationship(tx, { sourceId, targetId, ...(typeId && { typeId }) })!.id;
/** Everything, without when it was changed last. */
const everything = () =>
  JSON.stringify(
    Object.values(state()).map((records: ReadonlyMap<Id, object>) =>
      [...records.values()]
        .map((record) => JSON.stringify({ ...record, updatedAt: '' }))
        .toSorted(),
    ),
  );

describe('what a job has made', () => {
  it('goes, except what he has worked on or needs, with the reason', () => {
    const [topic, a, b, c, kind] = ai<[Id, Id, Id, Id, Id]>((tx) => {
      const inside = createTopic(tx, { name: 'Bộ nhớ đệm 🧠' }).id;
      const made = concepts(tx, 'A', 'B', 'C');
      updateConcepts(tx, made, { topicIds: [inside] });
      const used = createRelationshipType(tx, { name: 'đọc từ' }).id;
      connect(tx, made[0], made[1], used);
      return [inside, ...made, used];
    });
    const mine = he((tx) => {
      const id = concept(tx, 'Mine');
      connect(tx, id, a);
      updateConcepts(tx, [b], { missed: 'Của tôi' });
      return id;
    });
    expect(undo().toSorted()).toEqual([
      'A: needed by Mine → A',
      'B: changed missed',
      'Bộ nhớ đệm 🧠: needed by B',
    ]);
    expect([topic, a, b, c].map((id) => has('concepts', id) || has('topics', id))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect([has('relationshipTypes', kind), has('concepts', mine)]).toEqual([false, true]);
  });

  it('can be taken back although it has removed a result again that he had put back', () => {
    const id = he((tx) => concept(tx, 'A'));
    const result = ai((tx) => {
      const made = recordResult(tx, id, 'good')!;
      const record = tx.get('practiceResults', made)!;
      takeBackResult(tx, made);
      return record;
    });
    he((tx) => tx.put('practiceResults', result));
    ai((tx) => takeBackResult(tx, result.id));
    expect(undo()).toEqual([]);
    expect(get('concepts', id)).toMatchObject({ practiceCount: 1, lastResult: 'good' });
  });
});

describe('what a job has changed', () => {
  it('goes back field by field, and what he has changed since stays and is named', () => {
    const { id, field } = he((tx) => {
      const { id: source } = createField(tx, { name: 'Source', holds: 'text' });
      const made = concept(tx, 'Redis');
      setValue(tx, [made], source, 'redis.io');
      return { id: made, field: source };
    });
    ai((tx) => {
      updateConcepts(tx, [id], { title: 'REDIS', priority: 'high', otherNames: ['RDS'] });
      setValue(tx, [id], field, 'wikipedia');
    });
    he((tx) => updateConcepts(tx, [id], { title: 'Redis 8' }));
    expect(undo()).toEqual(['Redis 8: changed title']);
    expect(get('concepts', id)).toMatchObject({
      title: 'Redis 8',
      priority: 'medium',
      otherNames: [],
      values: { [field]: 'redis.io' },
    });
  });

  it('never loses a line that cannot be as it was, nor his words on it', () => {
    const { a, c, b, uses, first, second, third } = he((tx) => {
      const [one, two, three] = concepts(tx, 'A', 'B', 'C');
      const kind = 'rlt_uses';
      const all = {
        first: connect(tx, one, two, kind),
        second: connect(tx, two, three, kind),
        third: connect(tx, one, three, kind),
      };
      updateRelationship(tx, all.second, { label: 'để lưu tạm', note: 'TTL!' });
      return { a: one, b: two, c: three, uses: kind, ...all };
    });
    const other = ai((tx) => {
      const { id } = createRelationshipType(tx, { name: 'new' });
      changeRelationshipType(tx, first, id);
      changeRelationshipType(tx, second, id);
      reverseRelationship(tx, third);
      // It says what the first one has said before, but goes as well.
      connect(tx, a, b, uses);
      return id;
    });
    he((tx) => connect(tx, b, c, uses));
    expect(undo()).toEqual(['B → C: changed typeId', 'new: needed by B → C']);
    expect(get('relationships', first).typeId).toBe(uses);
    expect(get('relationships', second)).toMatchObject({
      typeId: other,
      label: 'để lưu tạm',
      note: 'TTL!',
    });
    expect(get('relationships', third)).toMatchObject({ sourceId: a, targetId: c });
  });
});

describe('what a job has deleted', () => {
  it.each([Infinity, 1])('returns with everything that was in it, %i at once', (limit) => {
    const { topic, folder, a, kind } = he((tx) => {
      const above = createTopic(tx, { name: 'Systems' }).id;
      const inside = createTopic(tx, { name: 'Redis', parentId: above }).id;
      const outer = createFolder(tx, { name: 'Interview' })!.id;
      const inner = createFolder(tx, { name: 'Khó 🔥', parentId: outer })!.id;
      createTableView(tx, { folderId: inner, name: 'Hard ones' });
      const [one, two] = concepts(tx, 'A', 'B');
      updateConcepts(tx, [one, two], { topicIds: [inside] });
      const used = createRelationshipType(tx, { name: 'dùng' }).id;
      connect(tx, one, two, used);
      recordResult(tx, one, 'partly');
      return { topic: inside, folder: outer, a: one, kind: used };
    });
    const before = everything();
    ai((tx) => {
      deleteTopic(tx, topic);
      deleteFolder(tx, folder);
      deleteRelationshipType(tx, kind);
      deleteConcepts(tx, [a]);
      // An AI often puts back in another way what it has removed. This goes, and does not prevent the old one.
      createTopic(tx, { name: 'Redis' });
      concept(tx, 'A');
    });
    expect(undo('job', { limit })).toEqual([]);
    expect(everything()).toBe(before);
  });

  it('says when his words on a line cannot return, because the two are connected again', () => {
    const [a, b] = he((tx) => concepts(tx, 'A', 'B'));
    const first = he((tx) => {
      const id = connect(tx, a, b);
      updateRelationship(tx, id, { label: 'khi hết hạn ⏳' });
      return id;
    });
    ai((tx) => deleteRelationships(tx, [first]));
    const second = he((tx) => connect(tx, b, a));
    expect(undo()).toEqual(['something deleted: changed label']);
    he((tx) => deleteRelationships(tx, [second]));
    expect(undo()).toEqual([]);
    expect(get('relationships', first).label).toBe('khi hết hạn ⏳');
  });

  it('completes what he has restored in between, bit by bit, without what the job had added', () => {
    const { java, redis, kafka, a } = he((tx) => {
      const [one, two, three] = ['Java', 'Redis', 'Kafka'].map(
        (name) => createTopic(tx, { name }).id,
      ) as [Id, Id, Id];
      const made = createConcept(tx, { title: 'A', topicIds: [one, two] });
      return { java: one, redis: two, kafka: three, a: made };
    });
    ai((tx) => deleteConcepts(tx, [a.id]));
    he((tx) => tx.put('concepts', a));
    ai((tx) => updateConcepts(tx, [a.id], { topicIds: [java, kafka] }));
    ai((tx) => deleteTopic(tx, java));
    he((tx) => updateTopic(tx, kafka, { name: 'Hàng đợi' }));
    expect(undo('job', { limit: 1 })).toEqual([]);
    expect(get('concepts', a.id).topicIds).toEqual([java, redis]);
    expect(get('topics', kafka).name).toBe('Hàng đợi');
  });

  it('gives back the topic to a concept that he has restored while the topic was still gone', () => {
    const { java, redis, a } = he((tx) => {
      const [one, two] = ['Java', 'Redis'].map((name) => createTopic(tx, { name }).id) as [Id, Id];
      return { java: one, redis: two, a: createConcept(tx, { title: 'A', topicIds: [one, two] }) };
    });
    ai((tx) => deleteConcepts(tx, [a.id]));
    ai((tx) => deleteTopic(tx, java));
    he((tx) => tx.put('concepts', { ...a, topicIds: [redis] }));
    expect(undo()).toEqual([]);
    expect(get('concepts', a.id).topicIds).toEqual([java, redis]);
  });

  describe('and somebody has put back', () => {
    let id: Id;
    let had: Concept;
    const remove = (tx: Tx) => deleteConcepts(tx, [id]);
    const putBack = (title: string) => (tx: Tx) => tx.put('concepts', { ...had, title });
    beforeEach(() => {
      id = he((tx) => concept(tx, 'Vì sao? ⏳'));
      had = get('concepts', id);
    });

    it('stays deleted when he has deleted it at last', () => {
      ai(remove);
      he(putBack('Của tôi'));
      he(remove);
      ai(putBack('Của tôi'));
      he(remove);
      expect(undo()).toEqual([]);
      expect(has('concepts', id)).toBe(false);
    });

    it('is as before when the job has put it back itself and changed it', () => {
      ai(remove);
      ai(putBack(had.title));
      ai((tx) => updateConcepts(tx, [id], { title: 'AI' }));
      expect(undo()).toEqual([]);
      expect(get('concepts', id).title).toBe('Vì sao? ⏳');
    });

    it('is named when the job had changed it before', () => {
      ai((tx) => updateConcepts(tx, [id], { title: 'AI' }));
      ai(remove);
      he(putBack('AI'));
      expect(undo()).toEqual(['AI: changed title']);
    });
  });
});
