import {
  COLLECTION_NAMES,
  isNewSpace,
  needingFieldsOf,
  type Id,
  type RecordRef,
  type Use,
} from '@/domain';
import type { RecordChange } from '@/contract';
import { DRAWINGS_OF_LIVING, TEXT_FIELDS } from '../history/deleted';
import { DEFINITIONS } from '../records/definitions';
import { idAtStart } from '../uses/links';
import { bringUpToDate } from '../uses/table';
import { spaceIn } from '../workspaces/spaces';

interface Row {
  of: Id;
  collection: RecordRef['collection'];
  id: Id;
  /** The batch that wrote the text; null when it is about to be saved. */
  revision?: number | null;
}

/** Everything in the database that refers to something `created` in a way that needs it. */
const REFERRING = COLLECTION_NAMES.flatMap((collection) =>
  needingFieldsOf(collection).map(([field, target]) => {
    const definition = DEFINITIONS[collection].fields[field]!;
    const [table, id, column] =
      definition.kind === 'ids'
        ? [definition.table, definition.owner, definition.item]
        : [DEFINITIONS[collection].table, 'id', 'column' in definition ? definition.column : ''];
    const statement = `SELECT t.${column} AS of, '${collection}' AS collection, t.${id} AS id
      FROM json_each(?2) r CROSS JOIN ${table} t ON t.workspace_id = ?1 AND t.${column} = r.value`;
    return { target, statement };
  }),
);

/** What the user has chosen in the fields that were created, and which of their choices. Both are in the values of a concept. */
const IN_VALUES = ['fields', 'choices'].map((target) => ({
  target,
  statement: `SELECT ${target === 'fields' ? 'v.key' : 'v.atom'} AS of, 'concepts' AS collection, t.id
    FROM concepts t CROSS JOIN json_tree(t.field_values) v WHERE t.workspace_id = ?1 AND t.field_values <> '{}'
    AND ${target === 'fields' ? 'v.key' : 'v.atom'} IN (SELECT value FROM json_each(?2))`,
}));

/** In Tech and Life, a question, a board or a template has become a concept with the same id, and the addresses from before lead to it. */
const addresses = (isNew: boolean) =>
  (isNew ? ['concepts', 'questions', 'boards', 'templates'] : ['concepts', 'questions'])
    .map((name) => `('/${name}/')`)
    .join(', ');
const behindAddress = (text: string) =>
  `substr(${text}, instr(${text}, a.address) + length(a.address))`;

/** The drawings on the pages of concepts, as `DRAWINGS_OF_LIVING` has those of boards. Needs `bringUpToDate`. */
const DRAWINGS_ON_PAGES = `
  SELECT shown.value AS id, 'concepts' AS owner_table, c.id AS owner_id
  FROM concepts c CROSS JOIN uses u ON u.workspace_id = ?1 AND u.table_name = 'documents' AND u.record_id = c.document_id
  CROSS JOIN json_each(u.drawing_ids) shown WHERE c.workspace_id = ?1`;

/**
 * Whose texts and drawings mention something created: those written since batch ?3, except the ones in ?4, and in addition the
 * pairs of text and id in ?5. What returns with its text or drawing is in ?6. Only in Tech and Life, a drawing in a text has such links. The ids are cut out of a text one after the other, because
 * taking all of them apart needs far more time.
 */
const mentioning = (isNew: boolean) => `
  WITH RECURSIVE addresses(address) AS (VALUES ${addresses(isNew)}),
  drawn(id, owner_table, owner_id) AS MATERIALIZED (SELECT id, owner_table, owner_id FROM (${isNew ? DRAWINGS_ON_PAGES : DRAWINGS_OF_LIVING})),
  -- D1 joins at most five parts at once.
  others(collection, id, text) AS MATERIALIZED (
    SELECT owner_table, owner_id, id FROM drawn
    UNION ALL SELECT value->>0, value->>1, value->>2 FROM json_each(?6)
    UNION ALL SELECT 'practiceResults', id, document_id FROM practice_results WHERE workspace_id = ?1 AND document_id IS NOT NULL
  ),
  written(id, revision, words) AS (
    SELECT id, revision, blocks FROM documents WHERE workspace_id = ?1 AND revision >= ?3
    UNION ALL SELECT t.id, t.revision, t.content FROM drawn b CROSS JOIN drawings t
      ON t.workspace_id = ?1 AND t.id = b.id WHERE t.revision >= ?3
  ),
  following(id, revision, address, rest) AS (
    SELECT t.id, t.revision, a.address, ${behindAddress('t.words')} FROM written t CROSS JOIN addresses a
    WHERE instr(t.words, a.address) > 0 AND t.id NOT IN (SELECT value FROM json_each(?4))
    UNION ALL
    SELECT a.id, a.revision, a.address, ${behindAddress('a.rest')} FROM following a WHERE instr(a.rest, a.address) > 0
  ),
  mentions(text, revision, of) AS MATERIALIZED (
    SELECT DISTINCT id, revision, ${idAtStart('head')} FROM (SELECT id, revision, substr(rest, 1, 100) AS head FROM following)
    UNION SELECT value->>0, NULL, value->>1 FROM json_each(?5)
  )
  SELECT m.of, m.revision, o.collection, o.id FROM mentions m JOIN (${TEXT_FIELDS.filter(
    ({ name }) => name !== 'practiceResults',
  )
    .map(
      ({ name, table, column }) =>
        `SELECT '${name}' AS collection, id, ${column} AS text FROM ${table} WHERE workspace_id = ?1 AND ${column} IS NOT NULL`,
    )
    .join(' UNION ALL ')}
    UNION ALL SELECT collection, id, text FROM others) o ON o.text = m.text
  WHERE m.of IN (SELECT value FROM json_each(?2))`;

const MENTION = /\/(?:concept|question)s\/([\w-]+)/g;
const MENTION_IN_NEW = /\/(?:concept|question|board|template)s\/([\w-]+)/g;

const wordsIn = (value: RecordChange['value']): string =>
  value && 'blocks' in value ? value.blocks : value && 'content' in value ? value.content : '';

interface Created {
  workspaceId: Id;
  /** With the batch that has created it. What was written before cannot mention it, unless it was there before that. */
  created: ReadonlyMap<RecordRef, number>;
  /** What the job has written itself in something new. That mentions other things, but is no reason to keep them. */
  untouchedTexts: readonly Id[];
  /** Texts and drawings as they are about to be saved. */
  texts: readonly RecordChange[];
  /** What was deleted and comes back now, with the id of its text or drawing. */
  returning: readonly (readonly [...owner: string[], text: Id])[];
  /** Records whose references are known already. */
  loaded: ReadonlySet<Id>;
}

/** What needs something that was created. */
export async function findUses(
  db: D1Database,
  { workspaceId, created, untouchedTexts, texts, returning, loaded }: Created,
): Promise<Use[]> {
  if (created.size === 0) return [];
  const isNew = isNewSpace(spaceIn(db));
  const since = new Map([...created].map(([{ id }, first]) => [id, first]));
  const kinds = Map.groupBy(created.keys(), ({ collection }) => collection);
  const isMentioned = kinds.has('concepts') || kinds.has('questions');
  const mentions = texts.flatMap(({ id, value }) =>
    [...wordsIn(value).matchAll(isNew ? MENTION_IN_NEW : MENTION)].map(([, of]) => [id, of]),
  );
  const referring = [...REFERRING, ...IN_VALUES].flatMap(({ target, statement }) => {
    const ids = kinds.get(target as RecordRef['collection'])?.map(({ id }) => id);
    return ids ? [db.prepare(statement).bind(workspaceId, JSON.stringify(ids))] : [];
  });
  const mentioned = db
    .prepare(mentioning(isNew))
    .bind(
      workspaceId,
      JSON.stringify([...since.keys()]),
      Math.min(...since.values()),
      JSON.stringify([...untouchedTexts, ...texts.map(({ id }) => id)]),
      JSON.stringify(mentions),
      JSON.stringify(returning),
    );
  const statements = [...referring, ...(isMentioned ? [mentioned] : [])];
  if (statements.length === 0) return [];
  const before = isMentioned && isNew ? bringUpToDate(db) : [];
  const results = (await db.batch<Row>([...before, ...statements])).slice(before.length);
  return results.flatMap(({ results: rows }, index) =>
    rows
      .filter(({ id }) => index >= referring.length || !loaded.has(id))
      .filter(({ of, revision }) => (revision ?? Infinity) >= since.get(of)!)
      .map(({ of, collection, id }) => ({ of, by: { collection, id } })),
  );
}
