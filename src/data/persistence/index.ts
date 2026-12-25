import type { DataGateway, SavedBatch, UnsavedChange } from '../gateway/types';
import { journal } from './journal';
import { createPersistenceQueue } from './queue';

export type { QueuedChange } from './queue';

let gateway: DataGateway | null = null;
type SavedListener = (saved: SavedBatch, sent: readonly UnsavedChange[]) => void;
const savedListeners = new Set<SavedListener>();
let settledListener = (): void => {};
let replacedListener = (): void => {};

export function getGateway(): DataGateway {
  if (!gateway) throw new Error('The workspace has not been started');
  return gateway;
}

export function connectGateway(next: DataGateway): void {
  gateway = next;
}

export function onChangesSaved(listener: SavedListener): () => void {
  savedListeners.add(listener);
  return () => savedListeners.delete(listener);
}

/** Called after every attempt to save, whether it was successful or not. */
export function onSaveSettled(listener: () => void): void {
  settledListener = listener;
}

/** Called when a save is refused because another tab has replaced all data. */
export function onWorkspaceReplaced(listener: () => void): void {
  replacedListener = listener;
}

export const persistence = createPersistenceQueue({
  save: (changes) => getGateway().applyChanges(changes),
  onSaved: (saved, sent) => {
    for (const listener of savedListeners) listener(saved, sent);
  },
  onSettled: () => settledListener(),
  onWorkspaceReplaced: () => replacedListener(),
  journal,
});

export const useSaveStatus = persistence.useStatus;
export { journal };
