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

export interface UnsavedFromBefore {
  file: Blob;
  /** The names of images that the browser could not read. They are not in the file. */
  missing: readonly string[];
  /** Only what is in the file, and what nobody can read. A tab with the old app may have left something since. */
  throwAway: () => Promise<void>;
}

/** Null when there is nothing. */
export async function readUnsavedFromBefore(): Promise<UnsavedFromBefore | null> {
  const texts = journals().map((key) => ({ key, text: localStorage.getItem(key) ?? '' }));
  // The texts are worth more. Nothing that could not be read at all is thrown away.
  const files = await readFiles().catch((error: unknown) => {
    console.warn(error);
    return null;
  });
  if (texts.length + (files?.length ?? 0) === 0) return null;
  const { file, skipped } = await createZip([
    ...texts.map(({ text }, index) => ({
      path: `changes/${index + 1}.json`,
      content: new Blob([text]),
      compress: true,
    })),
    ...(files ?? []).map((one) => ({ path: pathOf(one), content: one.blob })),
  ]);
  return {
    file,
    missing: (files ?? []).filter((one) => skipped.includes(pathOf(one))).map(({ name }) => name),
    async throwAway() {
      for (const { key, text } of texts) {
        if (localStorage.getItem(key) === text) localStorage.removeItem(key);
      }
      const known = new Set(files?.map(({ id }) => id));
      const isInFile = files && (await readFiles()).every(({ id }) => known.has(id));
      if (isInFile) indexedDB.deleteDatabase(DATABASE);
    },
  };
}

const pathOf = ({ id, name }: Attachment): string =>
  `files/${id} ${name.replaceAll(/[/\\]/g, '-')}`;
