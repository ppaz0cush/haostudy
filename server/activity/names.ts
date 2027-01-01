import {
  isContentTable,
  TABLE_NAMES,
  type ActivityThing,
  type ActivityType,
  type TableName,
} from '@/contract';
import { linkFieldsOf, type CollectionName, type Id } from '@/domain';
import { DEFINITIONS } from '../records/definitions';
import { NAMES } from '../shared/references';
import { inShort } from './in-short';
import { isOutside, type NotedTable } from './outline';
import { findOwners } from './owners';

export interface Ref {
  table: NotedTable;
  id: Id;
}
export const keyOf = ({ table, id }: Ref): string => `${table} ${id}`;
/** What belongs to no workspace, as programs call it. */
const NAMES_OUTSIDE = { settings: 'setting', renderPages: 'page of Render' } as const;
export const typeOf = (table: Ref['table']): ActivityType =>
  isOutside(table) ? NAMES_OUTSIDE[table] : NAMES[table];
export const isContent = ({ table }: Ref): boolean => !isOutside(table) && isContentTable(table);

/** What has no name of its own is called after something else. */
const NAMED_AFTER: { readonly [K in Ref['table']]?: readonly string[] } = {
  relationships: ['sourceId', 'targetId'],
  practiceResults: ['conceptId'],
};
/** Where the user finds what has no page of its own. */
const FOUND_AT: { readonly [K in Ref['table']]?: string } = {
  relationships: 'sourceId',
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
    ).join(' ')}
      WHEN 'renderPages' THEN (SELECT json_object('title', p.title) FROM render_pages p WHERE p.id = r.value->>1) END AS naming
    FROM json_each(?2) r)
  SELECT l."table", l.id, l.naming IS NOT NULL AS isLiving, coalesce(l.naming, (
    SELECT json_object(${FIELDS.map((field) => `'${field}', c.before->>'$.${field}'`).join(', ')})
    FROM changes c INDEXED BY changes_deletions
    WHERE c.workspace_id = ?1 AND c.table_name = l."table" AND c.record_id = l.id AND c.kind = 'delete'
      AND c.before IS NOT NULL ORDER BY c.revision DESC LIMIT 1),
    iif(l."table" = 'renderPages', (
      SELECT json_object('title', coalesce(n.before, n.after)->>'$.title') FROM ai_changes n
      WHERE n.workspace_id = ?1 AND n.table_name = 'renderPages' AND n.record_id = l.id ORDER BY n.first_revision DESC LIMIT 1), NULL)
  ) AS naming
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

  // A text is called after its concept.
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
    if (ref.table === 'settings') return ref.id;
    if (isContent(ref)) {
      const owner = owners.get(ref.id);
      return owner ? titleOf(owner) : ref.table === 'documents' ? 'a text' : 'a drawing';
    }
    const { naming } = known.get(keyOf(ref)) ?? {};
    if (!naming) return `a deleted ${typeOf(ref.table)}`;
    const parts = namedAfter(ref).map(titleOf);
    if (parts.length > 0) return parts.join(naming.directed ? ' → ' : ' – ');
    return inShort(String(naming.title ?? naming.name ?? ''), LENGTH) || 'Untitled';
  }
  const isThere = (ref: Ref): boolean =>
    ref.table === 'settings' ||
    (isContent(ref) ? owners.get(ref.id) : known.get(keyOf(ref)))?.isThere === true;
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
