import type { Id } from '@/domain';
import { readStored, type WireTables } from './records.ts';
import { readRenderPages } from './render-pages.ts';
import type { Source } from './source.ts';

/** What the user calls each document: its concept or template, or the question that it answers or tries to answer. */
export function nameOwners(records: WireTables): Map<Id, string> {
  const owners = new Map<Id, string>();
  for (const { documentId, title } of readStored(records, 'concepts')) {
    if (documentId) owners.set(documentId, `concept “${title}”`);
  }
  for (const { answerDocumentId, title } of readStored(records, 'questions')) {
    if (answerDocumentId) owners.set(answerDocumentId, `answer to “${title}”`);
  }
  const titles = new Map(readStored(records, 'questions').map(({ id, title }) => [id, title]));
  for (const { documentId, questionId } of readStored(records, 'attempts')) {
    if (documentId) owners.set(documentId, `attempt at “${titles.get(questionId) ?? ''}”`);
  }
  for (const { documentId, name } of readStored(records, 'templates')) {
    if (documentId) owners.set(documentId, `template “${name}”`);
  }
  return owners;
}

/** What the user calls the content with a checksum. */
export const nameFiles = ({ db }: Source): Map<string, string> =>
  new Map([
    ...readRenderPages(db).map(({ sha256, title }) => [sha256, `page “${title}”`] as const),
    ...db
      .prepare('SELECT sha256, name FROM attachments')
      .all()
      .map(({ sha256, name }) => [String(sha256), String(name)] as const),
  ]);
