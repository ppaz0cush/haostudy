import {
  isContentTable,
  isSearchTemplate,
  TABLE_NAMES,
  type ActivityThing,
  type ActivityType,
  type TableName,
} from '@/contract';
import { linkFieldsOf, type CollectionName, type Id } from '@/domain';
import { DEFINITIONS } from '../records/definitions';
import { NAMES } from '../shared/references';
import { inShort } from './in-short';
import { findOwners } from './owners';
import { nameSearchTemplates } from './search-settings';

export interface Ref {
  table: TableName | 'settings';
  id: Id;
}
export const keyOf = ({ table, id }: Ref): string => `${table} ${id}`;
export const typeOf = (table: Ref['table']): ActivityType =>
  table === 'settings' ? 'setting' : NAMES[table];
const isContent = ({ table }: Ref): boolean => table !== 'settings' && isContentTable(table);

/** What has no name of its own is called after something else. */
const NAMED_AFTER: { readonly [K in Ref['table']]?: readonly string[] } = {
  relationships: ['sourceId', 'targetId'],
  boardNodes: ['conceptId'],
  questionReviews: ['questionId'],
  attempts: ['questionId'],
  practiceResults: ['conceptId'],
};
/** Where the user finds what has no page of its own. */
const FOUND_AT: { readonly [K in Ref['table']]?: string } = {
  relationships: 'sourceId',
  boardFrames: 'boardId',
  boardNodes: 'boardId',
  questionReviews: 'questionId',
  attempts: 'questionId',
  practiceResults: 'conceptId',
  choices: 'fieldId',
  tableViews: 'folderId',
};

/** Enough for a list. */
const LENGTH = 150;
const LINKS = [...new Set([...Object.values(NAMED_AFTER).flat(), ...Object.values(FOUND_AT)])];
const FIELDS = ['title', 'name', 'directed', ...LINKS];

/** What says how the record in the row `t` is called. */
function namingOf(table: TableName): string {
  const parts = FIELDS.flatMap((field) => {
    const definition = DEFINITIONS[table].fields[field];
    return definition && 'column' in definition ? [`'${field}', t.${definition.column}`] : [];
  });
  return `json_object(${parts.join(', ')})`;
}

const NAMINGS = `
  WITH living AS MATERIALIZED (
    SELECT r.value->>0 AS "table", r.value->>1 AS id, CASE r.value->>0 ${TABLE_NAMES.map(
      (table) =>
        `WHEN '${table}' THEN (SELECT ${namingOf(table)} FROM ${DEFINITIONS[table].table} t
           WHERE t.workspace_id = ?1 AND t.id = r.value->>1)`,
    ).join(' ')} END AS naming
    FROM json_each(?2) r)
  SELECT l."table", l.id, l.naming IS NOT NULL AS isLiving, coalesce(l.naming, (
    SELECT json_object(${FIELDS.map((field) => `'${field}', c.before->>'$.${field}'`).join(', ')})
    FROM changes c INDEXED BY changes_deletions
    WHERE c.workspace_id = ?1 AND c.table_name = l."table" AND c.record_id = l.id AND c.kind = 'delete'
      AND c.before IS NOT NULL ORDER BY c.revision DESC LIMIT 1)) AS naming
  FROM living l`;

interface Known {
  isThere: boolean;
  /** As it is now, or as it was when it was deleted. Null when nobody knows it any more. */
  naming: Readonly<Record<string, string | number | null>> | null;
}

/** Says how things are called, where the user finds them, and whether they are still there. */
export async function nameThings(
  db: D1Database,
  workspaceId: Id,
  refs: readonly Ref[],
): Promise<(ref: Ref) => ActivityThing> {
  const idsOf = (name: Ref['table']) =>
    refs.flatMap(({ table, id }) => (table === name ? [id] : []));
  const owners = await findOwners(db, workspaceId, idsOf('documents'), idsOf('drawings'));
  const templates = await nameSearchTemplates(db, idsOf('settings'));
  const known = new Map<string, Known>();

  /** What a record refers to with one of its properties. */
  const linked = (ref: Ref, field: string): Ref[] => {
    const id = known.get(keyOf(ref))?.naming?.[field];
    const target = linkFieldsOf(ref.table as CollectionName).find(([name]) => name === field)?.[1];
    return id && target ? [{ table: target, id: String(id) }] : [];
  };
  const namedAfter = (ref: Ref): Ref[] =>
    (NAMED_AFTER[ref.table] ?? []).flatMap((field) => linked(ref, field));
  const placeOf = (ref: Ref): Ref | undefined => {
    if (isContent(ref)) return owners.get(ref.id);
    const field = FOUND_AT[ref.table];
    return field ? linked(ref, field)[0] : undefined;
  };

  // The text of an attempt is called after the attempt, and that after its question.
  let wanted: Ref[] = [...refs, ...owners.values()].filter((ref) => !isContent(ref));
  while (wanted.length > 0) {
    const { results } = await db
      .prepare(NAMINGS)
      .bind(workspaceId, JSON.stringify(wanted.map(({ table, id }) => [table, id])))
      .all<Ref & { isLiving: number; naming: string | null }>();
    for (const { table, id, isLiving, naming } of results) {
      known.set(keyOf({ table, id }), {
        isThere: isLiving === 1,
        naming: naming ? (JSON.parse(naming) as Known['naming']) : null,
      });
    }
    wanted = results
      .flatMap((ref) => [...namedAfter(ref), placeOf(ref) ?? []].flat())
      .filter((ref) => !known.has(keyOf(ref)));
  }

  function titleOf(ref: Ref): string {
    if (ref.table === 'settings') {
      if (!isSearchTemplate(ref.id)) return ref.id;
      return inShort(templates.get(ref.id) ?? 'a deleted search template', LENGTH);
    }
    if (isContent(ref)) {
      const owner = owners.get(ref.id);
      return owner ? titleOf(owner) : ref.table === 'documents' ? 'a text' : 'a drawing';
    }
    const { naming } = known.get(keyOf(ref)) ?? {};
    if (!naming) return `a deleted ${NAMES[ref.table]}`;
    const parts = namedAfter(ref).map(titleOf);
    if (parts.length > 0) return parts.join(naming.directed ? ' → ' : ' – ');
    return inShort(String(naming.title ?? naming.name ?? ''), LENGTH) || 'Untitled';
  }
  const isThere = (ref: Ref): boolean =>
    ref.table === 'settings'
      ? !isSearchTemplate(ref.id) || templates.has(ref.id)
      : (isContent(ref) ? owners.get(ref.id) : known.get(keyOf(ref)))?.isThere === true;
  const describe = (ref: Ref) => ({
    type: typeOf(ref.table),
    id: ref.id,
    title: titleOf(ref),
    exists: isThere(ref),
  });
  return (ref) => {
    const place = placeOf(ref);
    return { ...describe(ref), of: place ? describe(place) : null };
  };
}
