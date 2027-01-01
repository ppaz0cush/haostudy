import type { Attachment } from '@/domain';
import { createZip } from './zip';

/*
 * What the app before Tech and Life could not save, and has left in this browser. This one cannot read it, but it may be something that
 * the user has written. So he can download it as it is, and then throw it away. Once no browser of his has any, this file can go.
 */
const JOURNALS = ['haostudy:journal:', 'haostudy:unsaved:'];
const DATABASE = 'haostudy-unsaved';
const STORE = 'files';

const answerOf = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error));
  });

const journals = (): string[] =>
  Object.keys(localStorage).filter((key) => JOURNALS.some((prefix) => key.startsWith(prefix)));

async function readFiles(): Promise<Attachment[]> {
  // Opening it would create it.
  if (!(await indexedDB.databases()).some(({ name }) => name === DATABASE)) return [];
  const database = await answerOf(indexedDB.open(DATABASE));
  try {
    if (!database.objectStoreNames.contains(STORE)) return [];
    const request = database.transaction(STORE).objectStore(STORE).getAll();
    return (await answerOf<{ file: Attachment }[]>(request)).map(({ file }) => file);
  } finally {
    database.close();
  }
}

/** Null when there is nothing. */
export async function readUnsavedFromBefore(): Promise<Blob | null> {
  const texts = journals().map((key, index) => ({
    path: `changes/${index + 1}.json`,
    content: new Blob([localStorage.getItem(key) ?? '']),
    compress: true,
  }));
  const files = (await readFiles()).map(({ id, name, blob }) => ({
    path: `files/${id} ${name.replaceAll(/[/\\]/g, '-')}`,
    content: blob,
  }));
  if (texts.length + files.length === 0) return null;
  return (await createZip([...texts, ...files])).file;
}

export function throwAwayUnsavedFromBefore(): void {
  for (const key of journals()) localStorage.removeItem(key);
  indexedDB.deleteDatabase(DATABASE);
}
