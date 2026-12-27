import { restoreEntry, type CollectionName, type Id, type RecordRef } from '@/domain';
import type { PurgeRequest, TrashPage } from '@/contract';
import { createRecordingTx } from './entity-store';
import { idsIn } from './ids-in';
import { getGateway, journal, persistence } from './persistence';
import { rememberOriginal } from './publish';
import { checkNow, checkOrFail } from './sync';
import { transact } from './transactions';

const trash = () => getGateway().history;

/** A page of the trash. What this tab has deleted a moment ago is in it. */
export async function readTrash(after?: string): Promise<TrashPage> {
  await persistence.flush();
  return trash().readTrash(after);
}

type Counts = Partial<Record<CollectionName, number>>;

export interface RestoreResult {
  /** What exists again. */
  restored: Counts;
  /** What stays in the trash, because something that it belongs to does not exist. */
  incomplete: Counts;
  /** What stays in the trash, because the same has been created again since. */
  replaced: Counts;
  /** Links between a topic, concept or question that is back and another one that is still deleted. */
  lostLinks: number;
}

/**
 * Brings back everything that is still deleted of an entry, in the same way as undo does. It is a step like any
 * other and can be undone. Null when the entry has nothing left that could come back.
 */
export async function restoreFromTrash(step: string, label: string): Promise<RestoreResult | null> {
  // What others have deleted or created since decides about what fits. If this tab did not know that they have deleted the
  // same, it would take the restored record for an edit of something that is gone, and drop it.
  await checkOrFail();
  const records = await trash().readTrashEntry(step);
  if (!records) return null;
  const { restored, incomplete, replaced, unlinked } = transact({ label }, (tx) =>
    restoreEntry(tx, createRecordingTx(), records),
  );
  const { get } = createRecordingTx();
  for (const { collection, id, original } of unlinked) {
    const current = get(collection, id);
    if (current) rememberOriginal(id, current, original);
  }
  return {
    restored: count(restored),
    incomplete: count(incomplete),
    replaced: count(replaced),
    lostLinks: new Set(unlinked.flatMap(({ id, missing }) => missing.map((it) => `${id} ${it}`)))
      .size,
  };
}

function count(records: readonly RecordRef[]): Counts {
  const counts: Counts = {};
  for (const { collection } of records) counts[collection] = (counts[collection] ?? 0) + 1;
  return counts;
}

/**
 * Deletes everything in the trash for good, or only one entry or text. `revision` is what the user has seen: what came
 * into the trash after it stays. Undo in this tab can still bring back a concept, but not its text.
 */
export async function deleteForGood(
  revision: number,
  only: Pick<PurgeRequest, 'step' | 'content'> = {},
): Promise<void> {
  await persistence.flush();
  await trash().deleteForGood({ until: revision, ...only, keep: findUnsavedContent() });
  // This tab hears like any other that texts are gone.
  await checkNow();
}

/** Texts and drawings that some tab of this browser still has to save, or that a change like that refers to. */
const findUnsavedContent = (): Id[] => [
  ...idsIn(['document', 'drawing'], [journal.readRaw(), persistence.pending()]),
];
