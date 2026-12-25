import type { Id } from '@/domain';
import { readStored, type WireTables } from './records.ts';

/** What the user calls each document: its concept, or the question that it answers. */
export function nameOwners(records: WireTables): Map<Id, string> {
  const owners = new Map<Id, string>();
  for (const { documentId, title } of readStored(records, 'concepts')) {
    if (documentId) owners.set(documentId, `concept “${title}”`);
  }
  for (const { answerDocumentId, title } of readStored(records, 'questions')) {
    if (answerDocumentId) owners.set(answerDocumentId, `answer to “${title}”`);
  }
  return owners;
}
