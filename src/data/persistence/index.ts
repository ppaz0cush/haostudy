import type { DataGateway } from '../gateway/types';
import { journal } from './journal';
import { createPersistenceQueue } from './queue';

export type { QueuedChange, UnsavedWork } from './queue';

let gateway: DataGateway | null = null;

export function getGateway(): DataGateway {
  if (!gateway) throw new Error('The workspace has not been started');
  return gateway;
}

export function connectGateway(next: DataGateway): void {
  gateway = next;
}

type Handlers = Omit<Parameters<typeof createPersistenceQueue>[0], 'journal'>;

const notStarted = () => {
  throw new Error('The workspace has not been started');
};
let handlers: Handlers = {
  save: notStarted,
  catchUp: notStarted,
  onWorkspaceReplaced: () => {},
};

/** `sync.ts` knows how to save, and what to do with what others have saved. */
export function connectHandlers(next: Handlers): void {
  handlers = next;
}

export const persistence = createPersistenceQueue({
  save: (batchId, changes, lost) => handlers.save(batchId, changes, lost),
  catchUp: (delta) => handlers.catchUp(delta),
  repair: async (change) => (await handlers.repair?.(change)) ?? null,
  onWorkspaceReplaced: () => handlers.onWorkspaceReplaced(),
  journal,
});

export const useSaveStatus = persistence.useStatus;
export { journal };
