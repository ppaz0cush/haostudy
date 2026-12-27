import { gunzipSync } from 'node:zlib';
import type { UnsavedFile } from '../persistence/unsaved-files';
import type { Computer } from '../testing-computer';
import { runSql } from '../testing-server';
import { wordsIn } from './typed-words';

export const TABLES = [
  'topics',
  'subpages',
  'concepts',
  'concept_references',
  'relationships',
  'boards',
  'questions',
  'question_references',
  'question_reviews',
  'attempts',
  'documents',
  'drawings',
];

/** Of all data, also of what was put aside. */
export async function findStoredWords(): Promise<Set<string>> {
  const tables = await Promise.all(TABLES.map((table) => runSql(`SELECT * FROM ${table}`)));
  return wordsIn(tables);
}

/** In the history of the fields, which also contains the trash, and in earlier versions of texts and drawings. */
export async function findEarlierWords(): Promise<Set<string>> {
  const changes = await runSql('SELECT before FROM changes WHERE before IS NOT NULL');
  const versions = await runSql('SELECT record FROM content_versions');
  return wordsIn([changes, versions.map(({ record }) => unpack(record))]);
}

/** Long ones are not compressed. D1 returns binary data as a list of numbers. */
export const unpack = (record: unknown): string =>
  typeof record === 'string' ? record : gunzipSync(Uint8Array.from(record as number[])).toString();

/** In journals, which the next tab on this computer would read. */
export const findUnsavedWords = ({ storage }: Computer): Set<string> =>
  wordsIn(findJournals(storage));

const answerOf = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error));
  });

/** Files that are not on the server yet, or were not when their tab was closed. */
export async function findUnsavedFiles({ databases }: Computer): Promise<UnsavedFile[]> {
  // Opening it would create it, without what the app expects in it.
  const exists = (await databases.databases()).some(({ name }) => name === 'haostudy-unsaved');
  if (!exists) return [];
  const database = await answerOf(databases.open('haostudy-unsaved'));
  try {
    return await answerOf<UnsavedFile[]>(
      database.transaction('files').objectStore('files').getAll(),
    );
  } finally {
    database.close();
  }
}

export const findJournals = (storage: Storage): string[] =>
  Object.entries(storage).flatMap(([key, text]) =>
    key.includes(':journal:') ? [String(text)] : [],
  );
