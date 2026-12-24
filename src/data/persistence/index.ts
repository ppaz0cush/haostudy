import type { DataGateway, StorageChange } from '../gateway/types';
import { journal } from './journal';
import { createPersistenceQueue } from './queue';

export type { UnsavedChange } from './journal';
export type { QueuedChange, SaveStatus } from './queue';

let gateway: DataGateway | null = null;
const savedListeners = new Set<(changes: readonly StorageChange[]) => void>();

export function getGateway(): DataGateway {
  if (!gateway) throw new Error('The workspace has not been started');
  return gateway;
}

export function connectGateway(next: DataGateway): void {
  gateway = next;
}

export function onChangesSaved(listener: (changes: readonly StorageChange[]) => void): () => void {
  savedListeners.add(listener);
  return () => savedListeners.delete(listener);
}

export const persistence = createPersistenceQueue({
  save: (changes) => getGateway().applyChanges(changes),
  onSaved: (changes) => {
    for (const listener of savedListeners) listener(changes);
  },
  journal,
});

export const useSaveStatus = persistence.useStatus;
export { journal };
