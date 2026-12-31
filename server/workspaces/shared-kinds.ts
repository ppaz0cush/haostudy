import type { RecordChange, WireRecords } from '@/contract';
import { FALLBACK_RELATIONSHIP_TYPE_ID, isSame, restoreEntry, type Id } from '@/domain';
import { removalOfKinds } from '../connections/removal';
import { readTrashed, selectForReturn } from '../history/restoring/records';
import { SQL } from '../records/statements';
import { parseRows, prepareSelection, withIds } from '../shared/selection';
import { WorkingCopy } from '../shared/working-copy';
import { bothWorkspaces, otherWorkspace } from './spaces';
import { isCurrent, spaceOf, type WorkspaceRow } from './workspaces';

/**
 * The kinds of connection are the only records that two workspaces share: the main one and Draft. The Wiki has no connections, so nothing here ever looks at it. Each of
 * the two has its own copy, because its connections refer to it and because a version of
 * the app from before has to find it. Whatever happens to one copy happens to the other in the same step, with a revision, a history and a trash of its own there, so
 * open tabs learn about it as from any other change. Why: docs/decisions/0021-shared-kinds.md
 */
const KINDS = 'relationshipTypes';
type Kind = WireRecords[typeof KINDS];

/** What is about to be stored in one workspace. */
export interface Part {
  workspace: WorkspaceRow;
  changes: RecordChange[];
  lost: readonly RecordChange[];
}

const areAboutKinds = (changes: readonly RecordChange[]): boolean =>
  changes.some(({ table }) => table === KINDS);

/** Whether changes in this workspace concern the other one, too. What was put aside belongs to nobody else. */
export const areShared = (workspace: WorkspaceRow, changes: readonly RecordChange[]): boolean =>
  isCurrent(workspace) && areAboutKinds(changes);

/** What changes in one workspace mean for the other one. Null when that is nothing. */
export async function planForOther(
  db: D1Database,
  changes: readonly RecordChange[],
): Promise<Part | null> {
  const other = otherWorkspace(db);
  const workspace = await other
    ?.prepare("SELECT * FROM workspaces WHERE status = 'current'")
    .first<WorkspaceRow>();
  if (!other || !workspace) return null;
  const planned = await planKinds(other, workspace, changes);
  return planned.length > 0 ? { workspace, changes: planned, lost: [] } : null;
}

/**
 * Changes kinds and everything in this workspace that depends on them: connections of a deleted kind become "related to", and get their kind back when it
 * returns. The workspace was read before, so when somebody changes it in between, the guard of its revision refuses the result. All of it comes from one copy,
 * because the log has room for one change of a record in each batch.
 */
async function planKinds(
  db: D1Database,
  workspace: WorkspaceRow,
  changes: readonly RecordChange[],
): Promise<RecordChange[]> {
  const kinds = changes.filter(({ table }) => table === KINDS);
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
        (it.collection === 'relationships' && returning.has(it.value.typeId)) ||
        it.collection === 'boards',
    );

  const removal = removalOfKinds([...removals.keys()]);
  const load = [
    ...(trashed.length > 0 ? await selectForReturn(db, trashed) : []),
    present,
    ...removal.load,
  ];
  const loaded = await db.batch(load.map((selection) => prepareSelection(db, selection)));
  const copy = new WorkingCopy(
    workspace,
    load.map(({ table }, index) => [table, parseRows(loaded[index])] as const),
  );
  removal.change(copy);
  if (trashed.length > 0) restoreEntry(copy, copy.before, trashed);
  for (const kind of stored) copy.put(KINDS, kind);

  return copy.changes().map((change) => {
    if (change.table === KINDS) return removals.get(change.id) ?? change;
    if (change.table !== 'relationships') return change;
    // One entry of the trash, as where the kind was deleted.
    const kindBefore = copy.before.get('relationships', change.id)?.typeId;
    return { ...change, step: removals.get(kindBefore ?? '')?.step };
  });
}

/** The entries of the trash in which kinds are. */
const LAST_DELETIONS = `
  SELECT c.record_id AS id, c.step_id AS step, max(c.revision) FROM changes c INDEXED BY changes_deletions
  WHERE c.workspace_id = ?1 AND c.table_name = ?2 AND c.record_id IN (SELECT value FROM json_each(?3))
    AND c.kind = 'delete' AND c.before IS NOT NULL AND c.step_id IS NOT NULL
  GROUP BY c.record_id`;

/** When Draft was made with the kinds that everybody begins with (`0016_draft.sql`). */
const BEGINNING_OF_DRAFT = '2026-12-30T00:00:00.000Z';

/** Nobody has decided anything about it. Those of the main workspace are older, and never look like this. */
const isUntouched = ({ createdAt, updatedAt }: Kind): boolean =>
  createdAt === BEGINNING_OF_DRAFT && updatedAt === BEGINNING_OF_DRAFT;

/** The user sees no difference in the dates. */
const looksSame = (a: Kind, b: Kind): boolean =>
  isSame({ ...a, createdAt: '', updatedAt: '' }, { ...b, createdAt: '', updatedAt: '' });

const BOTH = `
  SELECT w.*,
    (SELECT json_group_array(json(${SQL[KINDS].record})) FROM relationship_types t WHERE t.workspace_id = w.id) AS kinds,
    (SELECT json_group_array(DISTINCT r.type_id) FROM relationships r
     WHERE r.workspace_id = w.id AND w.status = 'draft-current') AS used
  FROM workspaces w WHERE w.status IN ('current', 'draft-current')`;

/**
 * What makes the kinds of both workspaces the same where they are not: they were separate at first, are so in a version from before, and a backup brings those of
 * its time. Of two versions, the one that was changed last counts, and the other one is kept in the history. A kind that only one of both has comes to the other. Only
 * what Draft has had from the beginning is no reason for anything: when the user has deleted that in the main workspace, it goes.
 */
export async function planAlignment(db: D1Database): Promise<Part[]> {
  const both = bothWorkspaces(db);
  if (!both) return [];
  const [mainDb, draftDb] = both;
  // Only this one leaves the words of the question as they are.
  const { results } = await mainDb
    .prepare(BOTH)
    .all<WorkspaceRow & { kinds: string; used: string }>();
  const [main, draft] = (['main', 'draft'] as const).map((space) => {
    const row = results.find((one) => spaceOf(one) === space);
    if (!row) return null;
    const { kinds, used, ...workspace } = row;
    const list = JSON.parse(kinds) as Kind[];
    return {
      workspace,
      kinds: new Map(list.map((kind) => [kind.id, kind])),
      used: new Set(JSON.parse(used) as Id[]),
    };
  });
  if (!main || !draft) return [];

  const forMain: RecordChange[] = [];
  const forDraft: RecordChange[] = [];
  const lost = { main: [] as RecordChange[], draft: [] as RecordChange[] };
  const put = (value: Kind): RecordChange => ({ table: KINDS, id: value.id, value });
  for (const id of new Set([...main.kinds.keys(), ...draft.kinds.keys()])) {
    const [ofMain, ofDraft] = [main.kinds.get(id), draft.kinds.get(id)];
    if (!ofDraft) forDraft.push(put(ofMain!));
    else if (!ofMain) {
      if (!isUntouched(ofDraft) || draft.used.has(id)) forMain.push(put(ofDraft));
      // The app makes that one itself wherever it is missing.
      else if (id !== FALLBACK_RELATIONSHIP_TYPE_ID) {
        forDraft.push({ table: KINDS, id, value: null });
      }
    } else if (!looksSame(ofMain, ofDraft)) {
      if (!isUntouched(ofDraft) && ofDraft.updatedAt > ofMain.updatedAt) {
        forMain.push(put(ofDraft));
        lost.main.push(put(ofMain));
      } else {
        forDraft.push(put(ofMain));
        if (!isUntouched(ofDraft)) lost.draft.push(put(ofDraft));
      }
    }
  }
  if (forMain.length + forDraft.length === 0) return [];

  const [ofMain, ofDraft] = [main.workspace, draft.workspace];
  return [
    {
      workspace: ofMain,
      changes: forMain.length > 0 ? await planKinds(mainDb, ofMain, forMain) : [],
      lost: lost.main,
    },
    {
      workspace: ofDraft,
      changes: forDraft.length > 0 ? await planKinds(draftDb, ofDraft, forDraft) : [],
      lost: lost.draft,
    },
  ].filter(({ changes }) => changes.length > 0);
}

/** Those of these kinds that connections in the other workspace have. */
export async function findKindsUsedByOther(db: D1Database, ids: readonly Id[]): Promise<Id[]> {
  const other = otherWorkspace(db);
  if (!other || ids.length === 0) return [];
  const { results } = await other
    .prepare(
      `SELECT DISTINCT type_id AS id FROM relationships
       WHERE workspace_id = (SELECT id FROM workspaces WHERE status = 'current') AND type_id IN (SELECT value FROM json_each(?1))`,
    )
    .bind(JSON.stringify(ids))
    .all<{ id: Id }>();
  return results.map(({ id }) => id);
}
