import { COLLECTION_NAMES, needingFieldsOf, type Id, type RecordRef, type Use } from '@/domain';
import type { RecordChange } from '@/contract';
import { TEXT_FIELDS } from '../history/deleted';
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

const ADDRESSES = "('/concepts/'), ('/questions/')";
const behindAddress = (text: string) =>
  `substr(${text}, instr(${text}, a.address) + length(a.address))`;
/** What is no part of an id ends it. */
const ID_SIGNS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
const idAtStart = (text: string) =>
  `substr(${text}, 1, length(${text}) - length(ltrim(${text}, '${ID_SIGNS}')))`;

/**
 * Whose texts mention something created: those written since batch ?3, except the ones in ?4, and in addition the
 * pairs of text and id in ?5. What returns with its text is in ?6. The ids are cut out of a text one after the other, because
 * taking all of them apart needs far more time.
 */
const MENTIONING = `
  WITH RECURSIVE addresses(address) AS (VALUES ${ADDRESSES}),
  following(id, revision, address, rest) AS (
    SELECT t.id, t.revision, a.address, ${behindAddress('t.blocks')} FROM documents t CROSS JOIN addresses a
    WHERE t.workspace_id = ?1 AND t.revision >= ?3 AND instr(t.blocks, a.address) > 0
      AND t.id NOT IN (SELECT value FROM json_each(?4))
    UNION ALL
    SELECT a.id, a.revision, a.address, ${behindAddress('a.rest')} FROM following a WHERE instr(a.rest, a.address) > 0
  ),
  mentions(text, revision, of) AS MATERIALIZED (
    SELECT DISTINCT id, revision, ${idAtStart('head')} FROM (SELECT id, revision, substr(rest, 1, 100) AS head FROM following)
    UNION SELECT value->>0, NULL, value->>1 FROM json_each(?5)
  )
  SELECT m.of, m.revision, o.collection, o.id FROM mentions m JOIN (${TEXT_FIELDS.map(
    ({ name, table, column }) =>
      `SELECT '${name}' AS collection, id, ${column} AS text FROM ${table} WHERE workspace_id = ?1 AND ${column} IS NOT NULL`,
  ).join(' UNION ALL ')}
    UNION ALL SELECT value->>0, value->>1, value->>2 FROM json_each(?6)) o ON o.text = m.text
  WHERE m.of IN (SELECT value FROM json_each(?2))`;

const MENTION = /\/(?:concept|question)s\/([\w-]+)/g;

interface Created {
  workspaceId: Id;
  /** With the batch that has created it. What was written before cannot mention it, unless it was there before that. */
  created: ReadonlyMap<RecordRef, number>;
  /** What the job has written itself in something new. That mentions other things, but is no reason to keep them. */
  untouchedTexts: readonly Id[];
  /** Texts as they are about to be saved. */
  texts: readonly RecordChange[];
  /** What was deleted and comes back now, with the id of its text. */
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
    [...(value as { blocks: string }).blocks.matchAll(MENTION)].map(([, of]) => [id, of]),
  );
  const referring = REFERRING.flatMap(({ target, statement }) => {
    const ids = kinds.get(target)?.map(({ id }) => id);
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
