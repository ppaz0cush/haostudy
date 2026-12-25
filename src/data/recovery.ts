import type { Position } from '@/contract';
import type {
  FoundChange,
  SentChange,
  StorageChange,
  StoredWorkspace,
  UnsavedChange,
} from './gateway/types';
import { keepBelongings } from './belongings';
import { isSame, losesEdit, recognizeOwn, resolveChange } from './merge';
import { getGateway, journal, persistence } from './persistence';
import { keyOf } from './record-key';
import { fitTogether, mergeUnsaved, show } from './sync';

/** Others cannot change data that was put aside this often. */
const ATTEMPTS = 3;

/** Brings back what closed or crashed tabs could not save, merged with what is stored now. */
export async function recoverUnsavedChanges({ id, kept }: StoredWorkspace): Promise<void> {
  const contents = await journal.takeAbandoned();
  for (const content of contents.filter(({ workspaceId }) => workspaceId !== id)) {
    const position = kept.find((workspace) => workspace.id === content.workspaceId);
    const isSaved = position && (await saveLate(content.workspaceId, position, content.changes));
    if (isSaved) journal.forget(content);
    // It stays, in case that its data is brought back.
    else journal.leave(content);
  }

  const ours = contents.filter(({ workspaceId }) => workspaceId === id);
  const changes = ours
    .flatMap((content) => content.changes)
    .toSorted((a, b) => a.at.localeCompare(b.at));
  const stored = await findStored(id, changes);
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
  fitTogether(recovered);
  for (const content of ours) {
    content.lost.forEach(persistence.noteLost);
    journal.adopt(content, failed);
  }
  // The copies of the closed tabs go as soon as there is another one.
  persistence.secure();
}

/** Two tabs may have changed the same record before they were closed. Then both changes are combined. */
function recover(change: UnsavedChange, found: FoundChange): ReturnType<typeof mergeUnsaved> {
  const earlier = persistence.get(change.table, change.id);
  if (!earlier) return mergeUnsaved(found, change);
  const own = recognizeOwn(change, found);
  const value = resolveChange(own, earlier.value);
  if (losesEdit(own, value)) persistence.noteLost(own);
  const sent = [...(earlier.sent ?? []), ...(change.sent ?? [])];
  const step = change.step ?? earlier.step;
  return mergeUnsaved(found, {
    ...earlier,
    at: change.at,
    value,
    sent,
    step,
  } as UnsavedChange);
}

/**
 * Adds changes to data that was put aside before they were saved. Returns false when that is not possible, for
 * example because the data is not kept any more.
 */
export async function saveLate(
  workspaceId: string,
  position: Position,
  changes: readonly UnsavedChange[],
): Promise<boolean> {
  let { revision, head } = position;
  try {
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const stored = await findStored(workspaceId, changes);
      const late = changes.flatMap((change): SentChange[] => {
        const found = stored.get(keyOf(change))!;
        if (isStoredFile(change, found)) return [];
        const value = resolveChange(recognizeOwn(change, found), found.value);
        const { table, id, step, keepsVersion } = change;
        return isSame(value, found.value)
          ? []
          : [{ table, id, value, step, keepsVersion } as SentChange];
      });
      if (late.length === 0) return true;
      const result = await getGateway().save({
        id: crypto.randomUUID(),
        workspaceId,
        since: { revision, head },
        changes: late,
        lost: [],
        isLate: true,
      });
      if (result.type === 'saved') return true;
      if (result.type === 'refused' || !result.delta) return false;
      ({ revision, head } = result.delta.position);
    }
  } catch (error) {
    console.warn(error);
  }
  return false;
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
