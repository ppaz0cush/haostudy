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
    return {
      since: workspace ?? undefined,
      load: await selectForReturn(db, records),
      change: (copy) => bringBack(copy, records, step),
    };
  });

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

function bringBack(copy: WorkingCopy, records: readonly TrashedEntity[], step: Id): RestoredEntry {
  const practiced = new Set(
    records.flatMap((it) =>
      (it.collection === 'questions' || it.collection === 'concepts') && it.kind === 'delete'
        ? it.id
        : [],
    ),
  );
  const isAlone = (it: TrashedEntity) =>
    it.collection === 'practiceResults'
      ? !practiced.has(it.value.conceptId)
      : (it.collection === 'questionReviews' || it.collection === 'attempts') &&
        !practiced.has(it.value.questionId);
  const [alone, wanted] = [records.filter(isAlone), records.filter((it) => !isAlone(it))];
  const practice = alone.filter(({ kind }) => kind === 'delete');
  if (!wanted.some(({ kind }) => kind === 'delete')) {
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
      ...practice.map((it) => ({ ...describe(it), because: 'practice' as const })),
    ],
    unlinked: outcome.unlinked.map((it) => ({ ...describe(it), missing: it.missing })),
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
