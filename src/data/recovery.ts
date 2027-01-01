import { create } from 'zustand';
import { COLLECTION_NAMES } from '@/domain';
import type { FoundChange, StorageChange, UnsavedChange } from './gateway/types';
import { keepBelongings, mentions } from './belongings';
import { useEntities } from './entity-store';
import { readLeadsNow } from './leads';
import { losesEdit, recognizeOwn, reconcile } from './merge';
import { getGateway, journal, persistence } from './persistence';
import { keyOf } from './record-key';
import { fitTogether, mergeUnsaved, show } from './sync';

/** How much of what closed tabs have left stays where it is, because this version cannot read it or it is damaged. */
export const useUnreadable = create<{ count: number }>()(() => ({ count: 0 }));

/** Brings back what closed or crashed tabs could not save, merged with what is stored now. */
export async function recoverUnsavedChanges(id: string): Promise<void> {
  const { contents, unreadable } = await journal.takeAbandoned();
  // What belongs to data that was put aside stays where it is. It comes back with its data.
  for (const content of contents) if (content.workspaceId !== id) journal.leave(content);

  const ours = contents.filter(({ workspaceId }) => workspaceId === id);
  const changes = ours
    .flatMap((content) => content.changes)
    .toSorted((a, b) => a.at.localeCompare(b.at));
  // Whoever brings back a concept also has to know what is on its page (`keepBelongings`).
  const deletesConcepts = changes.some(({ table, value }) => table === 'concepts' && !value);
  const [stored] = await Promise.all([
    findStored(id, changes),
    deletesConcepts && readLeadsNow(),
  ]).catch((error: unknown) => {
    // The next attempt has to find them again. Otherwise the app would start without them, and say that everything is saved.
    for (const content of ours) journal.leave(content);
    throw error;
  });
  const failed = new Set<UnsavedChange>();
  const recovered: StorageChange[] = [];
  const overruled: UnsavedChange[] = [];
  for (const change of changes) {
    const found = stored.get(keyOf(change))!;
    if (isStoredFile(change, found)) continue;
    try {
      const merged = recover(change, found);
      recovered.push(merged.apply());
      overruled.push(...merged.overruled);
    } catch (error) {
      // It is damaged. Refusing to start would put everything else out of reach.
      console.warn(error);
      failed.add(change);
    }
  }
  show(recovered);
  keepBelongings(overruled);
  fitTogether([...recovered, ...findReferring(recovered)]);
  for (const content of ours) {
    content.lost.forEach(persistence.noteLost);
    journal.adopt(content, failed);
  }
  // The copies of the closed tabs go as soon as there is another one.
  persistence.secure();
  useUnreadable.setState({ count: unreadable + failed.size });
}

/** What others have saved may refer to something whose deletion was not saved here. */
function findReferring(recovered: readonly StorageChange[]): { table: string; id: string }[] {
  const deleted = new Set(recovered.flatMap(({ id, value }) => (value ? [] : [id])));
  if (deleted.size === 0) return [];
  const state = useEntities.getState();
  return COLLECTION_NAMES.flatMap((table) =>
    [...state[table].values()].flatMap((record) =>
      mentions(record, deleted) ? [{ table, id: record.id }] : [],
    ),
  );
}

/** Two tabs may have changed the same record before they were closed. Then both changes are combined. */
function recover(change: UnsavedChange, found: FoundChange): ReturnType<typeof mergeUnsaved> {
  const earlier = persistence.get(change.table, change.id);
  if (!earlier) return mergeUnsaved(found, change);
  const { value, last, lost } = reconcile(recognizeOwn(change, found), earlier.value);
  if (lost) persistence.noteLost(lost);
  const kept = value ?? last;
  if (kept && losesEdit(earlier, kept)) persistence.noteLost(earlier);
  return mergeUnsaved(found, {
    ...earlier,
    at: change.at,
    value,
    last: value ? undefined : (last ?? earlier.value ?? earlier.last),
    sent: [...(earlier.sent ?? []), ...(change.sent ?? [])],
    step: change.step ?? earlier.step,
  } as UnsavedChange);
}

async function findStored(
  workspaceId: string,
  changes: readonly UnsavedChange[],
): Promise<Map<string, FoundChange>> {
  const wanted = new Map(changes.map((change) => [keyOf(change), change]));
  if (wanted.size === 0) return new Map();
  const found = await getGateway().findRecords(workspaceId, [...wanted.values()]);
  return new Map(found.map((change) => [keyOf(change), change]));
}

/** Files never change, so one that is stored was saved completely. */
const isStoredFile = ({ table, value }: UnsavedChange, found: FoundChange): boolean =>
  table === 'attachments' && value !== null && found.value !== null;
