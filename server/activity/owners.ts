import type { CollectionName, Id } from '@/domain';
import {
  DRAWINGS_OF_LIVING,
  drawingsOfDeleted,
  TEXTS_OF_LIVING,
  textsOfDeleted,
} from '../history/deleted';

export interface Owner {
  table: CollectionName;
  id: Id;
  isThere: boolean;
}

/** Of these texts, the ones that are looked for, or that show a drawing that is looked for, and of the drawings that are boards. */
const ownersIn = (texts: string, drawings: string) => `
  WITH showing AS MATERIALIZED (
    SELECT id, blocks FROM documents
    WHERE json_array_length(?3) > 0 AND workspace_id = ?1 AND instr(blocks, '"drawingId"') > 0),
  wanted AS MATERIALIZED (
    SELECT value AS id, value AS text FROM json_each(?2)
    UNION ALL
    SELECT w.value, s.id FROM showing s CROSS JOIN json_each(?3) w WHERE instr(s.blocks, '"' || w.value || '"') > 0)
  SELECT w.id AS text, o.owner_table AS "table", o.owner_id AS id
  FROM (${texts}) o CROSS JOIN wanted w ON w.text = o.id
  UNION ALL SELECT o.id, o.owner_table, o.owner_id FROM (${drawings}) o
  WHERE o.id IN (SELECT value FROM json_each(?3))`;

/** What texts and drawings belong to. What is in the trash is only looked for when nothing that exists has them. */
export async function findOwners(
  db: D1Database,
  workspaceId: Id,
  documents: readonly Id[],
  drawings: readonly Id[],
): Promise<ReadonlyMap<Id, Owner>> {
  const owners = new Map<Id, Owner>();
  for (const isThere of [true, false]) {
    const missing = [documents, drawings].map((ids) => ids.filter((id) => !owners.has(id)));
    if (missing.flat().length === 0) break;
    const { results } = await db
      .prepare(
        isThere
          ? ownersIn(TEXTS_OF_LIVING, DRAWINGS_OF_LIVING)
          : ownersIn(textsOfDeleted(), drawingsOfDeleted()),
      )
      .bind(workspaceId, ...missing.map((ids) => JSON.stringify(ids)))
      .all<{ text: Id; table: CollectionName; id: Id }>();
    for (const { text, table, id } of results) {
      if (!owners.has(text)) owners.set(text, { table, id, isThere });
    }
  }
  return owners;
}
