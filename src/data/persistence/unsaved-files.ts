import type { Attachment, Id, IsoDateTime } from '@/domain';

/**
 * Files that are not on the server yet. They are too large for the journal, so they have a small database of
 * their own. It only bridges the time until they are saved, for the case that the browser crashes in between.
 */
export interface UnsavedFile {
  id: Id;
  /** The journal of the tab that is saving it. */
  owner: string;
  workspaceId: string;
  at: IsoDateTime;
  file: Attachment;
}

/** Another one than before Tech and Life (`../from-before.ts`). */
const DATABASE = 'haostudy-unsaved-files';
const STORE = 'files';

const answerOf = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error));
  });

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (opening) return opening;
  const request = indexedDB.open(DATABASE, 1);
  request.addEventListener('upgradeneeded', () =>
    request.result.createObjectStore(STORE, { keyPath: 'id' }),
  );
  opening = answerOf(request).then((database) => {
    // Another version of the app must be able to change it.
    database.addEventListener('versionchange', () => {
      database.close();
      opening = null;
    });
    return database;
  });
  // Allow another attempt after a failure.
  opening.catch(() => (opening = null));
  return opening;
}

/** Resolves when everything is on the disk, as far as the browser can tell. */
async function write(change: (store: IDBObjectStore) => void): Promise<void> {
  const database = await open();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE, 'readwrite');
    transaction.addEventListener('complete', () => resolve());
    transaction.addEventListener('error', () => reject(transaction.error));
    transaction.addEventListener('abort', () => reject(transaction.error));
    change(transaction.objectStore(STORE));
  });
}

export const storeUnsavedFile = (file: UnsavedFile): Promise<void> =>
  write((store) => void store.put(file));

export const forgetUnsavedFiles = (ids: readonly Id[]): Promise<void> =>
  write((store) => ids.forEach((id) => void store.delete(id)));

export async function readUnsavedFiles(): Promise<UnsavedFile[]> {
  const database = await open();
  return answerOf<UnsavedFile[]>(database.transaction(STORE).objectStore(STORE).getAll());
}
