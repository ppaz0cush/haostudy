import {
  afterDeletion,
  linksOf,
  type Attempt,
  type BoardNode,
  type CollectionName,
  type EntityChange,
  type Id,
  type Relationship,
} from '@/domain';
import type { PurgeRequest, TrashPage } from '@/contract';
import { createRecordingTx, useEntities } from './entity-store';
import type { DeletedRecord } from './gateway/history';
import { idsIn } from './ids-in';
import { getGateway, journal, persistence } from './persistence';
import { rememberOriginal } from './publish';
import { revert } from './revert';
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
  const changes = toChanges(records);
  const restored = revert({ changes });
  transact({ label }, (tx) => {
    for (const { collection, id, after } of restored) {
      if (after) tx.put(collection, after);
      else tx.remove(collection, id);
    }
  });
  return compare(changes);
}

function toChanges(records: readonly DeletedRecord[]): EntityChange[] {
  const nameOf = (collection: CollectionName, id: Id) => `${collection} ${id}`;
  const deleted = new Set(
    records.filter(({ kind }) => kind === 'delete').map(({ table, id }) => nameOf(table, id)),
  );
  const isDeleted = (collection: CollectionName, id: Id) => deleted.has(nameOf(collection, id));
  return records.map(
    ({ kind, table: collection, id, value: before }) =>
      ({
        collection,
        id,
        before,
        after: kind === 'delete' ? undefined : afterDeletion(collection, before, isDeleted),
      }) as EntityChange,
  );
}

/** What has come back of these changes, and what has not. Remembers what is missing. */
function compare(changes: readonly EntityChange[]): RestoreResult {
  const result: RestoreResult = { restored: {}, incomplete: {}, replaced: {}, lostLinks: 0 };
  const lostLinks = new Set<string>();
  const { get } = createRecordingTx();
  for (const { collection, id, before, after } of changes) {
    const current = get(collection, id);
    if (!after) {
      const isReplaced = !current && hasEverything(collection, before!);
      const counts = current ? result.restored : isReplaced ? result.replaced : result.incomplete;
      counts[collection] = (counts[collection] ?? 0) + 1;
      if (!current) continue;
    } else if (current) continue;
    const present = new Set(linksOf(collection, current ?? after!));
    const missing = linksOf(collection, before!).filter((link) => !present.has(link));
    for (const link of missing) lostLinks.add(`${id} ${link}`);
    if (current && missing.length > 0) rememberOriginal(id, current, before!);
  }
  return { ...result, lostLinks: lostLinks.size };
}

/** Whether everything exists that this place on a board, connection or attempt needs. */
function hasEverything(collection: CollectionName, record: object): boolean {
  const { boards, concepts, questions } = useEntities.getState();
  if (collection === 'relationships') {
    const { sourceId, targetId } = record as Relationship;
    return concepts.has(sourceId) && concepts.has(targetId);
  }
  if (collection === 'boardNodes') {
    const { boardId, conceptId } = record as BoardNode;
    return boards.has(boardId) && concepts.has(conceptId);
  }
  if (collection === 'attempts') return questions.has((record as Attempt).questionId);
  return false;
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
