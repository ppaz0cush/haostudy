import {
  restoreEntry,
  type Id,
  type RecordRef,
  type RestoredEntry as Outcome,
  type TrashedEntity,
} from '@/domain';
import { ApiError } from '../../http/errors';
import { edit, type Editor } from '../../shared/edit';
import { NAMES } from '../../shared/references';
import type { WorkingCopy } from '../../shared/working-copy';
import { findCurrentWorkspace } from '../../workspaces/workspaces';
import { readTrashed, selectForReturn } from './records';
import type { RestoredEntry } from './schema';

/** More would take longer than the server may calculate. In the app, the browser of the user does it. */
const MOST_AT_ONCE = 500;

/** Brings back what is still deleted of an entry of the trash, by the same rules as the app. */
export const restoreFromTrash = (editor: Editor, step: Id): Promise<RestoredEntry> =>
  edit(editor, async () => {
    const { db } = editor;
    const workspace = await findCurrentWorkspace(db);
    const records = workspace ? await readRecords(db, workspace.id, step) : [];
    const withConcept = workspace ? await hadConcept(db, workspace.id, step) : false;
    return {
      since: workspace ?? undefined,
      load: await selectForReturn(db, records),
      change: (copy) => bringBack(copy, records, step, withConcept),
    };
  });

/** Whether a concept was deleted in this step, also one that is back by now. */
const hadConcept = async (db: D1Database, workspaceId: string, step: Id): Promise<boolean> =>
  (await db
    .prepare(
      `SELECT 1 FROM changes INDEXED BY changes_by_step
       WHERE workspace_id = ?1 AND step_id = ?2 AND table_name = 'concepts' AND kind = 'delete' LIMIT 1`,
    )
    .bind(workspaceId, step)
    .first()) !== null;

async function readRecords(
  db: D1Database,
  workspaceId: string,
  step: Id,
): Promise<TrashedEntity[]> {
  const records = await readTrashed(db, workspaceId, step);
  if (records.length > MOST_AT_ONCE) {
    throw new ApiError(
      'too_large',
      `This entry consists of ${records.length} records. A program can bring back ${MOST_AT_ONCE} at once; the user can restore it in the app, on the page "Trash"`,
    );
  }
  return records;
}

/** Only programs ask for this, and the app never does. So what only the user does is left to him: bringing back a line that he has deleted on its own, a kind of line, or practice. */
function bringBack(
  copy: WorkingCopy,
  records: readonly TrashedEntity[],
  step: Id,
  withConcept: boolean,
): RestoredEntry {
  const practiced = new Set(
    records.flatMap((it) => (it.collection === 'concepts' && it.kind === 'delete' ? it.id : [])),
  );
  const isLine = ({ collection }: TrashedEntity) =>
    !withConcept && (collection === 'relationships' || collection === 'relationshipTypes');
  const isPractice = (it: TrashedEntity) =>
    it.collection === 'practiceResults' && !practiced.has(it.value.conceptId);
  const wanted = records.filter((it) => !isLine(it) && !isPractice(it));
  const deleted = records.filter(({ kind }) => kind === 'delete');
  const [lines, practice] = [deleted.filter(isLine), deleted.filter(isPractice)];
  if (!wanted.some(({ kind }) => kind === 'delete')) {
    if (lines.length > 0) {
      throw new ApiError(
        'refused',
        'These are only lines between concepts, or what lines can say. Only the user makes them, because he learns by it, so only he brings them back: in the app, on the page "Trash"',
      );
    }
    if (practice.length > 0) {
      throw new ApiError(
        'forbidden',
        'This is only practice, of something that exists. Only the user can bring that back, in the app on the page "Trash"',
      );
    }
    throw new ApiError(
      'not_found',
      `There is nothing with the id "${step}" in the trash: it was restored or deleted for good, or the id is not one of an entry`,
    );
  }
  const outcome = restoreEntry(copy, copy.before, wanted);
  if (outcome.restored.length === 0) throw nothingRestored(outcome);
  return {
    restored: outcome.restored.map(describe),
    changed: copy
      .changes()
      .filter(({ table, id, value }) => value && copy.before.get(table, id))
      .map(({ table, id }) => ({ type: NAMES[table], id })),
    stays: [
      ...outcome.incomplete.map(({ needs, ...it }) => ({
        ...describe(it),
        because: 'needs' as const,
        needs: needs.map(describe),
      })),
      ...outcome.replaced.map((it) => ({ ...describe(it), because: 'exists' as const })),
      ...lines.map((it) => ({ ...describe(it), because: 'lines' as const })),
      ...practice.map((it) => ({ ...describe(it), because: 'practice' as const })),
    ],
    unlinked: outcome.unlinked.map((it) => ({ ...describe(it), missing: it.missing })),
    renamed: [...copy.numbered],
  };
}

const describe = ({ collection, id }: RecordRef) => ({
  type: NAMES[collection],
  id,
});

function nothingRestored({ incomplete, replaced }: Outcome): ApiError {
  const needs = new Set(
    incomplete.flatMap((it) =>
      it.needs.map(({ collection, id }) => `${NAMES[collection]} "${id}"`),
    ),
  );
  return new ApiError(
    'inconsistent',
    needs.size > 0
      ? `Nothing was restored, because it cannot exist without what is deleted itself: ${[...needs].slice(0, 5).join(', ')}. Restore that first, and then this entry again`
      : `Nothing was restored, because the same was created again since: ${replaced.length === 1 ? `the ${NAMES[replaced[0]!.collection]}` : `all ${replaced.length} records`}`,
  );
}
