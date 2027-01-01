import { create } from 'zustand';
import type { SharedConcept, SharedConcepts } from '@/contract';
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
  /** Those that were deleted here while they were shared, and are back. They are private now, and somebody tells the user. */
  privateAgain: readonly Id[];
}
export const useSharing = create<SharingState>()(() => ({
  address: '',
  conceptIds: new Set(),
  privateAgain: [],
}));

export const useIsShared = (id: Id): boolean => useSharing(({ conceptIds }) => conceptIds.has(id));

/**
 * Deleted here, and whether this tab has known them as shared. Undo can be faster than saving, and then the server has never heard that they were gone. Once they are back, the server is
 * asked about them, and they are forgotten here.
 */
const ended = new Map<Id, boolean>();

/** How often this tab has changed something. A list that was asked for before the last time may not know it. */
let changes = 0;

export async function loadSharing(): Promise<void> {
  const before = changes;
  const { address, conceptIds } = await connection.get<SharedConcepts>('/sharing');
  if (before !== changes) return loadSharing();
  const { concepts } = useEntities.getState();
  const back = [...ended].filter(([id]) => concepts.has(id));
  useSharing.setState({ address, conceptIds: new Set(conceptIds.filter((id) => !ended.has(id))) });
  const privateNow: Id[] = [];
  for (const [id, wasShared] of back) {
    const isShared = conceptIds.includes(id);
    if (isShared) await makePrivate(id);
    else ended.delete(id);
    if (isShared || wasShared) privateNow.push(id);
  }
  if (privateNow.length === 0) return;
  useSharing.setState(({ privateAgain }) => ({ privateAgain: [...privateAgain, ...privateNow] }));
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

/** Returns what the server says about it. Fails when something is not saved yet: strangers get what the server has. */
export async function shareConcept(id: Id): Promise<SharedConcept> {
  if (!(await persistence.flush())) {
    throw new Error(
      'Something is not saved yet, and others would not see it. Try again when it is.',
    );
  }
  const shared = await connection
    .send<SharedConcept>('PUT', `/sharing/${id}`)
    // When only the answer was lost, it is public. Then he has to see that, as soon as the server can be asked again.
    .finally(() => changes++);
  ended.delete(id);
  useSharing.setState(({ conceptIds }) => ({
    address: shared.link.slice(0, -id.length - 1),
    conceptIds: new Set([...conceptIds, id]),
  }));
  return shared;
}

export async function stopSharing(id: Id): Promise<void> {
  await makePrivate(id);
  without(new Set([id]));
}

export const publicLinkOf = (id: Id): string => `${useSharing.getState().address}/${id}`;

/** For `publish`: these are about to disappear here. */
export function endSharing(ids: readonly Id[]): void {
  const { conceptIds } = useSharing.getState();
  const shared = new Set(ids.filter((id) => conceptIds.has(id)));
  for (const id of ids) ended.set(id, shared.has(id));
  if (shared.size > 0) without(shared);
}

useEntities.subscribe(({ concepts }, { concepts: before }) => {
  if (concepts === before) return;
  const { conceptIds } = useSharing.getState();
  // Somebody else has deleted it, and the server has ended this then.
  const gone = new Set([...conceptIds].filter((id) => before.has(id) && !concepts.has(id)));
  if (gone.size > 0) without(gone);
  const isBack = [...ended.keys()].some((id) => concepts.has(id) && !before.has(id));
  // When that fails, the next look at the list does it.
  if (isBack) void loadSharing().catch(console.warn);
});
