import type { Id } from '@/domain';
import { readStored, type WireTables } from './records.ts';
import { readRenderPages } from './render-pages.ts';
import type { Source } from './source.ts';

/** What the user calls each text: the concept whose page it is. */
export const nameOwners = (records: WireTables): Map<Id, string> =>
  new Map(
    readStored(records, 'concepts').flatMap(({ documentId, title }) =>
      documentId ? [[documentId, `“${title}”`] as const] : [],
    ),
  );

/** What the user calls the content with a checksum. */
export const nameFiles = ({ db }: Source): Map<string, string> =>
  new Map([
    ...readRenderPages(db).map(({ sha256, title }) => [sha256, `page “${title}”`] as const),
    ...db
      .prepare('SELECT sha256, name FROM attachments')
      .all()
      .map(({ sha256, name }) => [String(sha256), String(name)] as const),
  ]);
