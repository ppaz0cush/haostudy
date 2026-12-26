import type { Id } from '@/domain';
import { readStored, type WireTables } from './records.ts';
import type { Source } from './source.ts';

/** What the user calls each document: its concept or template, or the question that it answers. */
export function nameOwners(records: WireTables): Map<Id, string> {
  const owners = new Map<Id, string>();
  for (const { documentId, title } of readStored(records, 'concepts')) {
    if (documentId) owners.set(documentId, `concept “${title}”`);
  }
  for (const { answerDocumentId, title } of readStored(records, 'questions')) {
    if (answerDocumentId) owners.set(answerDocumentId, `answer to “${title}”`);
  }
  for (const { documentId, name } of readStored(records, 'templates')) {
    if (documentId) owners.set(documentId, `template “${name}”`);
  }
  return owners;
}

/** What the user calls the content with a checksum. */
export const nameFiles = ({ db }: Source): Map<string, string> =>
  new Map(
    db
      .prepare('SELECT sha256, name FROM attachments')
      .all()
      .map(({ sha256, name }) => [String(sha256), String(name)]),
  );
