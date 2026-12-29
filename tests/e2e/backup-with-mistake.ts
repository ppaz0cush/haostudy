import { readFileSync } from 'node:fs';

/** A backup of an early version with something that does not fit together, for a field that takes files. */
export function backupWithMistake() {
  const backup = JSON.parse(readFileSync('src/data/earlier-versions/version-2.json', 'utf8')) as {
    collections: { concepts: { topicIds: string[] }[] };
  };
  backup.collections.concepts[0]!.topicIds.push('top_gone');
  const buffer = Buffer.from(JSON.stringify(backup));
  return { name: 'notes.json', mimeType: 'application/json', buffer };
}
export const CORRECTION =
  '1 record with a reference to something that does not exist was corrected';
