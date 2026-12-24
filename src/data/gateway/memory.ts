import { COLLECTION_NAMES, type Attachment, type RichDocument } from '@/domain';
import type {
  DataGateway,
  StoredRecords,
  TableName,
  WorkspaceCollections,
  WorkspaceSnapshot,
} from './types';

type Row = StoredRecords[TableName];

/** Keeps everything in memory. Used by tests, and shows the smallest possible gateway. */
export function createMemoryGateway(initial?: WorkspaceSnapshot): DataGateway {
  let initialized = Boolean(initial);
  const tables = new Map<TableName, Map<string, Row>>();
  const table = (name: TableName) => {
    const existing = tables.get(name);
    if (existing) return existing;
    const created = new Map<string, Row>();
    tables.set(name, created);
    return created;
  };
  const fill = ({ collections, documents, attachments }: WorkspaceSnapshot) => {
    tables.clear();
    for (const [name, rows] of Object.entries({ ...collections, documents, attachments })) {
      for (const row of rows as Row[]) table(name as TableName).set(row.id, row);
    }
  };
  const collections = () =>
    Object.fromEntries(
      COLLECTION_NAMES.map((name) => [name, [...table(name).values()]]),
    ) as unknown as WorkspaceCollections;
  if (initial) fill(initial);

  return {
    loadWorkspace: async () => (initialized ? collections() : null),
    applyChanges: async (changes) => {
      for (const { table: name, id, value } of changes) {
        if (value) table(name).set(id, structuredClone(value));
        else table(name).delete(id);
      }
    },
    getDocument: async (id) => table('documents').get(id) as RichDocument | undefined,
    getAttachment: async (id) => table('attachments').get(id) as Attachment | undefined,
    exportAll: async () => ({
      collections: collections(),
      documents: [...table('documents').values()] as RichDocument[],
      attachments: [...table('attachments').values()] as Attachment[],
    }),
    replaceAll: async (snapshot) => {
      initialized = true;
      fill(snapshot);
    },
  };
}
