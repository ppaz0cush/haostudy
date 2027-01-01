import type { RecordChange, WireRecords } from '@/contract';
import {
  ASKS_ABOUT_ID,
  deleteRelationshipType,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  isSame,
  isSharedKind,
  restoreEntry,
  STARTING_RECORDS,
  type Id,
  type Space,
} from '@/domain';
import { readTrashed, selectForReturn } from '../history/restoring/records';
import { SQL } from '../records/statements';
import {
  CURRENT_WORKSPACE,
  isOneOf,
  parseRows,
  prepareSelection,
  select,
  withIds,
  type Selection,
} from '../shared/selection';
import { WorkingCopy } from '../shared/working-copy';
import { databaseOf, otherSpace, spaceIn } from './spaces';
import { isCurrent, spaceOf, type WorkspaceRow } from './workspaces';

/**
 * The kinds of line are the only records that Tech and Life share. Each of the two has its own copy, because its lines refer to it. Whatever happens to one copy happens to the
 * other in the same step, with a revision, a history and a trash of its own there, so open tabs learn about it as from any other change. Why: docs/decisions/0026-shared-kinds.md
 */
const KINDS = 'relationshipTypes';
type Kind = WireRecords[typeof KINDS];

/** What is about to be stored in one workspace. */
export interface Part {
  workspace: WorkspaceRow;
  changes: readonly RecordChange[];
  lost: readonly RecordChange[];
}

const kindsIn = (changes: readonly RecordChange[]): RecordChange[] =>
  changes.filter(({ table, id }) => table === KINDS && isSharedKind(id));

/** Whether changes in this workspace concern the other one, too. What was put aside belongs to nobody else. */
export const areShared = (workspace: WorkspaceRow, changes: readonly RecordChange[]): boolean =>
  isCurrent(workspace) && kindsIn(changes).length > 0;

/** What changes in one workspace mean for the other one. Null when that is nothing. */
export async function planForOther(
  db: D1Database,
  changes: readonly RecordChange[],
): Promise<Part | null> {
  const other = databaseOf(otherSpace(spaceIn(db)), db);
  const workspace = await other
    .prepare("SELECT * FROM workspaces WHERE status = 'current'")
    .first<WorkspaceRow>();
  if (!workspace) return null;
  const planned = await planKinds(other, workspace, kindsIn(changes));
  return planned.length > 0 ? { workspace, changes: planned, lost: [] } : null;
}

/**
 * Changes kinds and the lines of this workspace that depend on them: those of a deleted kind become "related to", and get their kind back when it returns. The workspace was read
 * before, so when somebody changes it in between, the guard of its revision refuses the result. All of it comes from one copy, because the log has room for one change of a record
 * in each batch.
 */
async function planKinds(
  db: D1Database,
  workspace: WorkspaceRow,
  kinds: readonly RecordChange[],
): Promise<RecordChange[]> {
  const removals = new Map(
    kinds
      .filter(({ id, value }) => !value && id !== FALLBACK_RELATIONSHIP_TYPE_ID)
      .map((change) => [change.id, change]),
  );
  const stored = kinds.flatMap(({ value }) => (value ? [value as Kind] : []));
  const present = withIds(
    KINDS,
    kinds.map(({ id }) => id),
  );
  const [found, deleted] = await db.batch([
    prepareSelection(db, present),
    db
      .prepare(LAST_DELETIONS)
      .bind(workspace.id, KINDS, JSON.stringify(stored.map(({ id }) => id))),
  ]);
  const known = new Set(parseRows(found).map(({ id }) => id));
  const returning = new Set(stored.flatMap(({ id }) => (known.has(id) ? [] : id)));
  const steps = (deleted!.results as { id: Id; step: Id }[]).filter(({ id }) => returning.has(id));
  const trashed = (
    await Promise.all(
      [...new Set(steps.map(({ step }) => step))].map((step) =>
        readTrashed(db, workspace.id, step),
      ),
    )
  )
    .flat()
    .filter(
      (it) =>
        (it.collection === KINDS && returning.has(it.id)) ||
        (it.collection === 'relationships' && returning.has(it.value.typeId)),
    );

  const load: Selection[] = [
    ...(trashed.length > 0 ? await selectForReturn(db, trashed) : []),
    present,
    linesBeside([...removals.keys()]),
  ];
  const loaded = await db.batch(load.map((selection) => prepareSelection(db, selection)));
  const copy = new WorkingCopy(
    workspace,
    load.map(({ table }, index) => [table, parseRows(loaded[index])] as const),
  );
  for (const id of removals.keys()) deleteRelationshipType(copy, id);
  if (trashed.length > 0) restoreEntry(copy, copy.before, trashed);
  for (const kind of stored) copy.put(KINDS, kind);

  return copy.changes().map((change) => {
    if (change.table === KINDS) return removals.get(change.id) ?? change;
    // One entry of the trash, as where the kind was deleted.
    const kindBefore = copy.before.get('relationships', change.id)?.typeId;
    return { ...change, step: removals.get(kindBefore ?? '')?.step };
  });
}

/** All lines between concepts that a line of these kinds joins, because two of them can say the same once they are "related to". */
function linesBeside(kindIds: readonly Id[]): Selection {
  const isOfKind = isOneOf('r.type_id', kindIds);
  const pairs = `FROM relationships r WHERE r.workspace_id = ${CURRENT_WORKSPACE} AND ${isOfKind.sql}`;
  return select('relationships', {
    sql: `(t.source_id, t.target_id) IN (SELECT r.source_id, r.target_id ${pairs}
          UNION SELECT r.target_id, r.source_id ${pairs})`,
    values: [...isOfKind.values, ...isOfKind.values],
  });
}

/** The entries of the trash in which kinds are. */
const LAST_DELETIONS = `
  SELECT c.record_id AS id, c.step_id AS step, max(c.revision) FROM changes c INDEXED BY changes_deletions
  WHERE c.workspace_id = ?1 AND c.table_name = ?2 AND c.record_id IN (SELECT value FROM json_each(?3))
    AND c.kind = 'delete' AND c.before IS NOT NULL AND c.step_id IS NOT NULL
  GROUP BY c.record_id`;

interface Version {
  kind: Kind;
  changedAt: string;
}

/** A new order does not change the date of a kind, so the log is asked as well. It knows nothing about what a backup has brought. */
const BOTH = `
  SELECT w.*, (
    SELECT json_group_array(json_object('kind', json(${SQL[KINDS].record}), 'changedAt', max(t.updated_at, coalesce((
      SELECT c.at FROM changes c INDEXED BY changes_by_record
      WHERE c.workspace_id = t.workspace_id AND c.table_name = '${KINDS}' AND c.record_id = t.id AND c.kind = 'update' AND c.before IS NOT NULL
      ORDER BY c.revision DESC LIMIT 1), ''))))
    FROM relationship_types t WHERE t.workspace_id = w.id AND t.id <> '${ASKS_ABOUT_ID}'
  ) AS kinds
  FROM workspaces w WHERE w.status LIKE '%current%'`;

/**
 * What makes the kinds of both workspaces the same where they are not: they were separate for a day, and a backup of one workspace brings those of its time. Of two versions, the
 * one that was changed last counts, and the other one is kept in the history. A kind that only one of both has comes to the other.
 */
export async function planAlignment(db: D1Database): Promise<Part[]> {
  const { results } = await db.prepare(BOTH).all<WorkspaceRow & { kinds: string }>();
  const sideOf = (space: Space) => {
    const row = results.find((one) => spaceOf(one) === space);
    if (!row) return null;
    const { kinds, ...workspace } = row;
    const versions = JSON.parse(kinds) as Version[];
    return {
      workspace,
      db: databaseOf(space, db),
      kinds: new Map(versions.map((version) => [version.kind.id, version])),
      changes: [] as RecordChange[],
      lost: [] as RecordChange[],
    };
  };
  const [tech, life] = [sideOf('tech'), sideOf('life')];
  if (!tech || !life) return [];

  for (const id of new Set([...tech.kinds.keys(), ...life.kinds.keys()])) {
    const [ofTech, ofLife] = [tech.kinds.get(id), life.kinds.get(id)];
    if (ofTech && ofLife && looksSame(ofTech.kind, ofLife.kind)) continue;
    const isFromLife = !ofTech || (ofLife !== undefined && isLater(ofLife, ofTech));
    const [to, given, replaced] = isFromLife ? [tech, ofLife!, ofTech] : [life, ofTech, ofLife];
    to.changes.push({ table: KINDS, id, value: given.kind });
    if (replaced && !isUntouched(replaced.kind)) {
      to.lost.push({ table: KINDS, id, value: replaced.kind });
    }
  }
  return Promise.all(
    [tech, life]
      .filter(({ changes }) => changes.length > 0)
      .map(async ({ workspace, db: own, changes, lost }) => ({
        workspace,
        changes: await planKinds(own, workspace, changes),
        lost,
      })),
  );
}

/** The user sees no difference in the dates. */
const looksSame = (a: Kind, b: Kind): boolean =>
  isSame({ ...a, createdAt: '', updatedAt: '' }, { ...b, createdAt: '', updatedAt: '' });

/** It is as every workspace has it from the beginning, so nobody has decided anything about it. */
const isUntouched = (kind: Kind): boolean =>
  STARTING_RECORDS.tech.relationshipTypes.some((one) => isSame(one, kind));

const isLater = (one: Version, other: Version): boolean =>
  !isUntouched(one.kind) && (isUntouched(other.kind) || one.changedAt > other.changedAt);
