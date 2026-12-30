import { currentSchemaVersion, type Position, type WorkspaceCollections } from '@/contract';
import { COLLECTION_NAMES } from '@/domain';
import { API_BASE } from '@/shared/config/space';

/**
 * The metadata of the workspace as the server had it at one moment. With it, a start only has to ask for what has
 * changed since. Nothing that this browser has not saved yet is ever part of it; that is in the journal.
 */
export interface WorkspaceCopy {
  id: string;
  position: Position;
  collections: WorkspaceCollections;
  /** When everything was loaded for the last time. */
  loadedAt: number;
}

/** Whatever the reason is that something is missing: the server has everything, so the app must start. */
export const isComplete = (copy: Partial<WorkspaceCopy>): copy is WorkspaceCopy =>
  Boolean(copy.id && copy.position?.head) &&
  COLLECTION_NAMES.every((name) => Array.isArray(copy.collections?.[name]));

export interface CopyStore {
  /** Null when there is none that this version of the app can use. */
  read: () => Promise<WorkspaceCopy | null>;
  write: (copy: WorkspaceCopy) => Promise<void>;
  remove: () => Promise<void>;
}

const CACHE = 'haostudy-copy';
const ADDRESS = `${API_BASE}/copy-of-the-workspace`;

/** One text is faster to store and to read than thousands of records in a database. */
export const browserCopy: CopyStore = {
  async read() {
    const response = await caches.match(ADDRESS, { cacheName: CACHE });
    const { version, ...copy } = ((await response?.json()) ?? {}) as WorkspaceCopy & {
      version?: number;
    };
    return version === currentSchemaVersion() ? copy : null;
  },
  async write(copy) {
    const text = JSON.stringify({ version: currentSchemaVersion(), ...copy });
    await (await caches.open(CACHE)).put(ADDRESS, new Response(text));
  },
  async remove() {
    await caches.delete(CACHE);
  },
};
