import { COLLECTION_NAMES, needingFieldsOf, type Id, type RecordRef, type Use } from '@/domain';
import type { RecordChange } from '@/contract';
import { DRAWINGS_OF_LIVING, TEXT_FIELDS } from '../history/deleted';
import { DEFINITIONS } from '../records/definitions';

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

const ADDRESSES = "('/concepts/'), ('/questions/')";
const behindAddress = (text: string) =>
  `substr(${text}, instr(${text}, a.address) + length(a.address))`;
/** What is no part of an id ends it. */
const ID_SIGNS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
export const idAtStart = (text: string): string =>
  `substr(${text}, 1, length(${text}) - length(ltrim(${text}, '${ID_SIGNS}')))`;

/**
 * Whose texts and drawings mention something created: those written since batch ?3, except the ones in ?4, and in addition the
 * pairs of text and id in ?5. What returns with its text or drawing is in ?6. A drawing in a text has no such links. The ids are cut out of a text one after the other, because
 * taking all of them apart needs far more time.
 */
const MENTIONING = `
  WITH RECURSIVE addresses(address) AS (VALUES ${ADDRESSES}),
  boards_drawn(id, owner_id) AS MATERIALIZED (SELECT id, owner_id FROM (${DRAWINGS_OF_LIVING})),
  -- D1 joins at most five parts at once.
  others(collection, id, text) AS MATERIALIZED (
    SELECT 'boards', owner_id, id FROM boards_drawn
    UNION ALL SELECT value->>0, value->>1, value->>2 FROM json_each(?6)
    UNION ALL SELECT 'practiceResults', id, document_id FROM practice_results WHERE workspace_id = ?1 AND document_id IS NOT NULL
  ),
  written(id, revision, words) AS (
    SELECT id, revision, blocks FROM documents WHERE workspace_id = ?1 AND revision >= ?3
    UNION ALL SELECT t.id, t.revision, t.content FROM boards_drawn b CROSS JOIN drawings t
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
  const since = new Map([...created].map(([{ id }, first]) => [id, first]));
  const kinds = Map.groupBy(created.keys(), ({ collection }) => collection);
  const isMentioned = kinds.has('concepts') || kinds.has('questions');
  const mentions = texts.flatMap(({ id, value }) =>
    [...wordsIn(value).matchAll(MENTION)].map(([, of]) => [id, of]),
  );
  const referring = [...REFERRING, ...IN_VALUES].flatMap(({ target, statement }) => {
    const ids = kinds.get(target as RecordRef['collection'])?.map(({ id }) => id);
    return ids ? [db.prepare(statement).bind(workspaceId, JSON.stringify(ids))] : [];
  });
  const mentioning = db
    .prepare(MENTIONING)
    .bind(
      workspaceId,
      JSON.stringify([...since.keys()]),
      Math.min(...since.values()),
      JSON.stringify([...untouchedTexts, ...texts.map(({ id }) => id)]),
      JSON.stringify(mentions),
      JSON.stringify(returning),
    );
  const statements = [...referring, ...(isMentioned ? [mentioning] : [])];
  if (statements.length === 0) return [];
  const results = await db.batch<Row>(statements);
  return results.flatMap(({ results: rows }, index) =>
    rows
      .filter(({ id }) => index >= referring.length || !loaded.has(id))
      .filter(({ of, revision }) => (revision ?? Infinity) >= since.get(of)!)
      .map(({ of, collection, id }) => ({ of, by: { collection, id } })),
  );
}
