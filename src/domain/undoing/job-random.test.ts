import { expect, it } from 'vitest';
import { createRecordingTx } from '@/data/entity-store';
import { ai, has, he, notesOf, startWorking, state, takeBack, tryOut } from '@/data/testing-jobs';
import {
  changeRelationshipType,
  COLLECTION_NAMES,
  correctResult,
  createChoice,
  createConcept,
  createField,
  createFolder,
  createRelationship,
  createRelationshipType,
  createTableView,
  createTopic,
  deleteChoice,
  deleteConcepts,
  deleteField,
  deleteFolder,
  deleteRelationships,
  deleteRelationshipType,
  deleteTableView,
  deleteTopic,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  idsIn,
  isSameConnection,
  linkFieldsOf,
  listsOf,
  moveFolder,
  moveTableView,
  moveTopic,
  PERMANENT_IDS,
  RATINGS,
  recordResult,
  renameFolder,
  restoreEntry,
  reverseRelationship,
  setValue,
  takeBackResult,
  TYPE_FIELD_ID,
  updateChoice,
  updateConcepts,
  updateRelationship,
  updateTableView,
  updateTopic,
  type CollectionName,
  type Id,
  type RecordRef,
  type Stay,
  type TrashedEntity,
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
function doSomething(
  tx: Tx,
  below: (limit: number) => number,
  words: string,
  trash: readonly TrashedEntity[][],
): string {
  const all = <K extends CollectionName>(collection: K) => [...tx.list(collection)];
  const any = (collection: CollectionName): Id => {
    const records = all(collection);
    return records[below(Math.max(records.length, 1))]?.id ?? 'none';
  };
  const some = (collection: CollectionName) =>
    [...new Set([any(collection), any(collection)].slice(0, below(3)))].filter(
      (id) => id !== 'none',
    );
  const rating = () => RATINGS[below(RATINGS.length)]!;
  const none = (id: Id) => (id === 'none' ? null : id);
  const type = () => {
    const types = all('choices').filter(({ fieldId }) => fieldId === TYPE_FIELD_ID);
    return types[below(types.length + 1)]?.id ?? null;
  };
  const kind = () =>
    all('relationshipTypes').filter(({ id }) => id !== FALLBACK_RELATIONSHIP_TYPE_ID);
  const own = <K extends 'fields' | 'choices'>(collection: K) => {
    const records = all(collection).filter(({ id }) => !PERMANENT_IDS.includes(id));
    return records[below(Math.max(records.length, 1))]?.id ?? 'none';
  };
  const actions: Record<string, () => unknown> = {
    createConcept: () =>
      createConcept(tx, { title: words, topicIds: some('topics'), typeId: type() }),
    createTopic: () =>
      createTopic(tx, { name: words, parentId: below(2) > 0 ? none(any('topics')) : null }),
    createKind: () => createRelationshipType(tx, { name: words, directed: below(2) > 0 }),
    createFolder: () =>
      createFolder(tx, { name: words, parentId: below(2) > 0 ? none(any('folders')) : null }),
    createTableView: () =>
      tx.get('folders', any('folders')) &&
      createTableView(tx, { folderId: any('folders'), name: words }),
    createField: () => createField(tx, { name: words, holds: 'choices', isMultiple: below(2) > 0 }),
    createChoice: () => createChoice(tx, { fieldId: any('fields'), name: words }),
    moveTopic: () => moveTopic(tx, any('topics'), below(3) > 0 ? none(any('topics')) : null),
    moveFolder: () => moveFolder(tx, any('folders'), below(3) > 0 ? none(any('folders')) : null),
    moveTableView: () => moveTableView(tx, any('tableViews'), any('folders')),
    connect: () =>
      createRelationship(tx, {
        sourceId: any('concepts'),
        targetId: any('concepts'),
        typeId: any('relationshipTypes'),
      }),
    practice: () => recordResult(tx, any('concepts'), rating()),
    correct: () => correctResult(tx, any('practiceResults'), rating()),
    takeBackResult: () => takeBackResult(tx, any('practiceResults')),
    rename: () => updateConcepts(tx, some('concepts').slice(0, 1), { title: words }),
    otherNames: () => updateConcepts(tx, some('concepts').slice(0, 1), { otherNames: [words] }),
    file: () => updateConcepts(tx, some('concepts'), { topicIds: some('topics') }),
    changeType: () => updateConcepts(tx, some('concepts'), { typeId: type() }),
    setValue: () => {
      const choice = tx.get('choices', own('choices'));
      if (choice) setValue(tx, some('concepts'), choice.fieldId, [choice.id]);
    },
    renameTopic: () => updateTopic(tx, any('topics'), { name: words }),
    renameFolder: () => renameFolder(tx, any('folders'), words),
    renameTableView: () => updateTableView(tx, any('tableViews'), { name: words }),
    renameChoice: () => updateChoice(tx, any('choices'), { name: words }),
    label: () => updateRelationship(tx, any('relationships'), { label: words }),
    changeKind: () => changeRelationshipType(tx, any('relationships'), any('relationshipTypes')),
    reverse: () => reverseRelationship(tx, any('relationships')),
    deleteConcepts: () => deleteConcepts(tx, some('concepts')),
    deleteTopic: () => deleteTopic(tx, any('topics')),
    deleteFolder: () => deleteFolder(tx, any('folders')),
    deleteTableView: () => deleteTableView(tx, any('tableViews')),
    deleteField: () => deleteField(tx, own('fields')),
    deleteChoice: () => deleteChoice(tx, own('choices')),
    deleteKind: () => kind()[0] && deleteRelationshipType(tx, kind()[below(kind().length)]!.id),
    disconnect: () => deleteRelationships(tx, some('relationships')),
    restore: () => restoreEntry(tx, createRecordingTx(), trash[below(trash.length)] ?? []),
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

/** Without what a result says about the one before: it follows the app's own rules, which guess when both are the same. */
const show = () =>
  COLLECTION_NAMES.flatMap((collection) =>
    [...state()[collection].values()].map((record) =>
      JSON.stringify({
        collection,
        ...record,
        updatedAt: undefined,
        createdAt: undefined,
        previousRating: undefined,
      }),
    ),
  ).toSorted();

const reasonsOf = (stays: Iterable<[RecordRef, Stay]>) =>
  [...stays].map(([{ id }, { because, fields }]) => [id, because, fields].join(' ')).toSorted();

/**
 * What `show` says without fields and choices that are named. One that has come back from the trash stays when concepts have a value in it, because a deletion leaves values where they are, and nobody can
 * tell then whether somebody has given them since.
 */
const without = (named: ReadonlySet<Id>, records: readonly string[]) =>
  records.filter((record) => {
    const { collection, id, fieldId } = JSON.parse(record) as Record<string, string>;
    const isField = collection === 'fields' || collection === 'choices';
    return !isField || ![id!, fieldId!].some((one) => named.has(one));
  });

/** So few of each that both often do something to the same one. */
function beginWith(tx: Tx): void {
  const kinds = tx
    .list('relationshipTypes')
    .filter(({ id }) => id !== FALLBACK_RELATIONSHIP_TYPE_ID);
  for (const { id } of kinds.slice(1)) deleteRelationshipType(tx, id);
  const topics = ['T1', 'T2'].map((name) => createTopic(tx, { name }).id);
  const concepts = ['C1', 'C2', 'C3', 'C4'].map(
    (title, index) => createConcept(tx, { title, topicIds: topics.slice(0, index % 3) }).id,
  );
  concepts.forEach((sourceId, index) => {
    const targetId = concepts[(index + 1) % concepts.length]!;
    createRelationship(tx, { sourceId, targetId, typeId: kinds[index % 2]?.id });
  });
  const field = createField(tx, { name: 'F', holds: 'choices', isMultiple: true });
  const choices = ['a', 'b'].map((name) => createChoice(tx, { fieldId: field.id, name })!.id);
  setValue(tx, concepts.slice(0, 2), field.id, choices);
  const folder = createFolder(tx, { name: 'O' })!;
  createTableView(tx, { folderId: folder.id, name: 'V' });
}

type Records = ReturnType<typeof state>;

const exists = (records: Records, id: Id) =>
  COLLECTION_NAMES.some((collection) => records[collection].has(id));

/** Every link in a list, like the topics of a concept. */
const linksIn = (records: Records) =>
  new Set(
    COLLECTION_NAMES.flatMap((collection) =>
      listsOf(collection).flatMap(([field]) =>
        [...records[collection].values()].flatMap((record) =>
          idsIn(record, field).map((other) => `${field} ${record.id} ${other}`),
        ),
      ),
    ),
  );

/**
 * Knows which links have to be there when a job has been taken back: those that the others have left there. After both have
 * added and removed the same one several times, nobody can tell whose it is.
 */
function watchLinks() {
  const links = new Map<string, boolean | 'unclear'>();
  /** How often each has changed since the job has started. */
  const changes = new Map<string, number>();
  let hasStarted = false;
  return {
    act(who: string, had: Records, wasDeleted: (id: Id) => boolean) {
      hasStarted ||= who === 'job';
      const [old, now] = [linksIn(had), linksIn(state())];
      for (const link of new Set([...links.keys(), ...old, ...now])) {
        const ends = link.split(' ').slice(1);
        const [before, after] = [had, state()].map((records) =>
          ends.filter((id) => exists(records, id)),
        ) as [Id[], Id[]];
        const isDeleted = before.some((id) => !after.includes(id));
        const isBack = after.some((id) => !before.includes(id) && wasDeleted(id));
        const isChanged = old.has(link) !== now.has(link);
        const count = changes.get(link) ?? 0;
        if (hasStarted && (isChanged || isBack)) changes.set(link, count + 1);
        if (who === 'job') continue;
        // Whoever deletes one of the two has not separated them.
        if (isDeleted) {
          if (hasStarted) links.set(link, 'unclear');
        } else if (isBack) {
          if (now.has(link) !== links.get(link)) links.set(link, 'unclear');
        } else if (isChanged) links.set(link, count > 1 ? 'unclear' : now.has(link));
      }
    },
    check(isNamed: (id: Id) => boolean, where: string) {
      const now = linksIn(state());
      for (const link of new Set([...links.keys(), ...now])) {
        const [, id, other] = link.split(' ') as [string, Id, Id];
        const isExpected = links.get(link) ?? false;
        if (isExpected === 'unclear' || ![id, other].every((end) => exists(state(), end))) continue;
        if (!isNamed(id) && !isNamed(other)) expect(now.has(link), link + where).toBe(isExpected);
      }
    },
  };
}

/** Lets both do something, and knows what may not be missing afterwards. */
function startWatching(seed: number) {
  const below = startRolling(seed);
  const log: string[] = [String(seed)];
  /** What he has written last, unless he or another job has changed or deleted it since. */
  const his = new Map<Id, string>();
  const createdByAi = new Map<Id, string>();
  /** Who has deleted something last, and what he had written in it until then. */
  const deletedBy = new Map<Id, { who: string; name?: string }>();
  let trash: TrashedEntity[][] = [];
  /** Until the job is taken back: who has done what is not that clear afterwards. */
  let links: ReturnType<typeof watchLinks> | undefined = watchLinks();
  startWorking();
  const empty = state();
  he(beginWith);
  links.act('he', empty, () => false);
  return {
    below,
    /** `who` is he, or a job. */
    act(who: string) {
      const had = state();
      const work = (tx: Tx) => log.push(doSomething(tx, below, `${who} ${log.length}`, trash));
      if (who === 'he') he(work);
      else ai(work, who);
      links?.act(who, had, (id) => deletedBy.has(id));
      const entry: TrashedEntity[] = [];
      for (const collection of COLLECTION_NAMES) {
        const [old, now] = [had[collection], state()[collection]];
        for (const [id, record] of now) {
          const [name, isNew] = [nameOf(record), !old.has(id)];
          const last = isNew ? deletedBy.get(id) : undefined;
          // What somebody puts back that he has deleted himself is as before.
          if (who !== 'he' && isNew && last?.who !== who) createdByAi.set(id, who);
          if (who === 'job' || (!isNew && nameOf(old.get(id)!) === name)) continue;
          if (who === 'he' && (!last || last.name === name)) his.set(id, name);
          else his.delete(id);
        }
        for (const [id, value] of old) {
          const isGone = !now.has(id);
          if (!isGone && now.get(id) === value) continue;
          entry.push({
            collection,
            id,
            kind: isGone ? 'delete' : 'update',
            value,
          } as TrashedEntity);
          if (!isGone) continue;
          deletedBy.set(id, { who, ...(his.has(id) && { name: his.get(id)! }) });
          if (who !== 'job') his.delete(id);
        }
      }
      const isIn = ({ id }: TrashedEntity) => entry.some((other) => other.id === id);
      if (!entry.some(({ kind }) => kind === 'delete')) return;
      trash = [...trash.map((earlier) => earlier.filter((record) => !isIn(record))), entry];
    },
    /** Somebody can also have worked in texts, which only their owners know here. */
    undo(job: string, limit: number, isWorkedInTexts: boolean) {
      log.push('', ...show(), `undo ${job}, ${limit} at once`);
      const texts = [...state().concepts.keys()].map((id): RecordRef => ({
        collection: 'concepts',
        id,
      }));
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
      if (!hasSeveralBetweenTwo) {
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
      for (const [id, name] of names) {
        if (name.startsWith(`${job} `)) expect(reasons.has(id), id + where).toBe(true);
      }
      for (const [id, creator] of createdByAi) {
        if (creator === job && names.has(id)) expect(reasons.has(id), id + where).toBe(true);
      }
      links?.check((id) => reasons.has(id), where);
      links = undefined;
      for (const [, { by }] of stays) if (by) expect(names.has(by.id), where).toBe(true);
      for (const { id, practiceCount, practicedAt } of state().concepts.values()) {
        const dates = [...state().practiceResults.values()]
          .filter((result) => result.conceptId === id)
          .map((result) => result.practicedAt);
        expect([practiceCount, practicedAt], where).toEqual([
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
      for (const last of deletedBy.values()) delete last.name;
      return { where, named: reasons };
    },
  };
}

it('leaves nothing broken and loses nothing, whatever both have done', () => {
  const start = Number(process.env.FROM ?? 0);
  const seeds = Number(process.env.SEEDS ?? 1000);
  for (let seed = start; seed < start + seeds; seed += 1) {
    const { below, act, undo } = startWatching(seed);
    for (let turn = 0; turn < 25; turn += 1) act('he');
    const before = show();
    const limit = [Infinity, 1, 5][below(3)]!;
    const others = [[], ['he'], ['he', 'other'], ['other']][below(4)]!;
    for (let count = 0; count < 15; count += 1) act(['job', ...others][below(others.length + 1)]!);
    const left = show();
    const { where, named: staying } = undo('job', limit, others.length > 0);
    if (others.length === 0) {
      expect(without(staying, show()), where).toEqual(without(staying, before));
    }
    if (below(2) === 0) {
      const { named } = undo('job/undo', limit, false);
      expect(without(named, show()), where).toEqual(without(named, left));
      continue;
    }
    for (let count = 0; count < 4; count += 1) act(['he', ...others][below(others.length + 1)]!);
    undo('job/undo', limit, true);
    if (others.includes('other')) undo('other', limit, true);
  }
});
