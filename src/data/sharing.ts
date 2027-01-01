import { create } from 'zustand';
import type { SharedConcepts } from '@/contract';
import type { Id } from '@/domain';
import { connection } from './account';
import { useEntities } from './entity-store';
import { persistence } from './persistence';

/**
 * Which concepts everybody can read who has their link. Only the server knows, and it is no part of the knowledge: it is in no history and no backup, and what is deleted is private when it
 * comes back. So it is asked for beside everything else, and a tab may show it a moment late.
 */
interface SharingState {
  /** Where everybody finds them. Empty until it was loaded. */
  address: string;
  conceptIds: ReadonlySet<Id>;
  /** Those that were deleted here while they were shared, and are back. Somebody tells the user that they are private now. */
  privateAgain: readonly Id[];
}
export const useSharing = create<SharingState>()(() => ({
  address: '',
  conceptIds: new Set(),
  privateAgain: [],
}));

export const useIsShared = (id: Id): boolean => useSharing(({ conceptIds }) => conceptIds.has(id));

/** Deleted here while they were shared. Undo can be faster than saving, and then the server has never heard that they were gone. */
const ended = new Set<Id>();

/** How often this tab has changed something. A list that was asked for before the last time may not know it. */
let changes = 0;

export async function loadSharing(): Promise<void> {
  const before = changes;
  const { address, conceptIds } = await connection.get<SharedConcepts>('/sharing');
  if (before !== changes) return loadSharing();
  const { concepts } = useEntities.getState();
  const wrong = conceptIds.filter((id) => ended.has(id));
  useSharing.setState({ address, conceptIds: new Set(conceptIds.filter((id) => !ended.has(id))) });
  // Without a connection, this could not be done at once.
  for (const id of wrong) if (concepts.has(id)) await makePrivate(id);
}

function without(ids: ReadonlySet<Id>): void {
  changes++;
  useSharing.setState(({ conceptIds }) => ({
    conceptIds: new Set([...conceptIds].filter((id) => !ids.has(id))),
  }));
}

async function makePrivate(id: Id): Promise<void> {
  await connection.send('DELETE', `/sharing/${id}`);
  changes++;
  ended.delete(id);
}

/** Returns the link. Fails when something is not saved yet: strangers get what the server has. */
export async function shareConcept(id: Id): Promise<string> {
  if (!(await persistence.flush())) {
    throw new Error(
      'Something is not saved yet, and others would not see it. Try again when it is.',
    );
  }
  await connection.send('PUT', `/sharing/${id}`);
  changes++;
  ended.delete(id);
  await loadSharing();
  return publicLinkOf(id);
}

export async function stopSharing(id: Id): Promise<void> {
  await makePrivate(id);
  without(new Set([id]));
}

export const publicLinkOf = (id: Id): string => `${useSharing.getState().address}/${id}`;

/** Call it for concepts that are about to be deleted here. Says which of them are shared. */
export function endSharing(ids: readonly Id[]): Id[] {
  const { conceptIds } = useSharing.getState();
  const shared = ids.filter((id) => conceptIds.has(id));
  for (const id of shared) ended.add(id);
  if (shared.length > 0) without(new Set(shared));
  return shared;
}

useEntities.subscribe(({ concepts }, { concepts: before }) => {
  if (concepts === before) return;
  const { conceptIds } = useSharing.getState();
  // Somebody else has deleted it, and the server has ended this then.
  const gone = new Set([...conceptIds].filter((id) => before.has(id) && !concepts.has(id)));
  if (gone.size > 0) without(gone);
  const back = [...ended].filter((id) => concepts.has(id) && !before.has(id));
  if (back.length === 0) return;
  useSharing.setState(({ privateAgain }) => ({ privateAgain: [...privateAgain, ...back] }));
  // When that fails, the next look at the list does it.
  for (const id of back) void makePrivate(id).catch(console.warn);
});
