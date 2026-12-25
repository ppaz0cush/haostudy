import { gunzipSync } from 'node:zlib';
import type { Computer } from '../testing-computer';
import { runSql } from '../testing-server';
import { wordsIn } from './typed-words';

export const TABLES = [
  'topics',
  'concepts',
  'concept_references',
  'relationships',
  'boards',
  'questions',
  'question_reviews',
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

export const findJournals = (storage: Storage): string[] =>
  Object.entries(storage).flatMap(([key, text]) =>
    key.includes(':journal:') ? [String(text)] : [],
  );
