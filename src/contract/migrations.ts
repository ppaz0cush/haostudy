import { COLLECTION_NAMES, type CollectionName, type RichDocument } from '@/domain';
import type { TableName, WorkspaceCollections, WorkspaceSnapshot } from './stored';

interface Added {
  collections: Partial<WorkspaceCollections>;
  documents: readonly RichDocument[];
}

export interface Migration {
  /** The schema version that this migration produces. */
  version: number;
  description: string;
  /** Turns one stored record of the previous version into the new shape. */
  // Old shapes are by definition not described by the current types.
  // oxlint-disable-next-line typescript/no-explicit-any
  tables: Partial<Record<TableName, (record: any) => unknown>>;
  /**
   * What everybody gets once, with this version. It needs fixed ids and dates, because the database adds the same with a
   * migration of its own. Whoever deletes it does not get it again. A function when it depends on what is there.
   */
  adds?: Added | ((collections: WorkspaceCollections) => Added);
}

/**
 * Append-only, beginning with version 23. Each entry upgrades what a browser has not saved yet, the history and backup files, so data written by any earlier version stays
 * readable (docs/database.md).
 */
const MIGRATIONS: readonly Migration[] = [
  {
    version: 23,
    description: 'Concepts can have other names',
    tables: { concepts: (concept) => ({ otherNames: [], ...concept }) },
  },
];

/** The data of Tech and Life begin with it. What was stored before belongs to other workspaces, and nothing reads it. */
export const FIRST_SCHEMA_VERSION = 22;

export const currentSchemaVersion = (migrations: readonly Migration[] = MIGRATIONS): number =>
  migrations.at(-1)?.version ?? FIRST_SCHEMA_VERSION;

/** Upgrades a single record, for changes that were journaled by an older version. */
export const migrateRecord = (
  table: TableName,
  record: object,
  fromVersion: number,
  migrations: readonly Migration[] = MIGRATIONS,
): object =>
  migrations
    .filter(({ version }) => version > fromVersion)
    .reduce((current, { tables }) => (tables[table]?.(current) as object) ?? current, record);

/** Upgrades a change that was put aside by an older version, together with what it was based on. */
export const migrateChange = <
  C extends {
    table: TableName;
    value: object | null;
    base?: object | undefined;
    last?: object | undefined;
  },
>(
  change: C,
  fromVersion: number,
  migrations: readonly Migration[] = MIGRATIONS,
): C => {
  const upgrade = (record: object) => migrateRecord(change.table, record, fromVersion, migrations);
  return {
    ...change,
    value: change.value && upgrade(change.value),
    base: change.base && upgrade(change.base),
    ...(change.last && { last: upgrade(change.last) }),
  };
};

/** Data put aside by an older version can contain newer records, which stay as they are. */
const addMissing = <T extends { id: string }>(
  records: readonly T[],
  added: readonly T[] = [],
): T[] => {
  const ids = new Set(records.map(({ id }) => id));
  return [...records, ...added.filter(({ id }) => !ids.has(id))];
};

export function migrateSnapshot(
  snapshot: WorkspaceSnapshot,
  fromVersion: number,
  migrations: readonly Migration[] = MIGRATIONS,
): WorkspaceSnapshot {
  let { documents, drawings, attachments } = snapshot;
  // Collections that came later were empty.
  let collections: WorkspaceCollections = {
    ...Object.fromEntries(COLLECTION_NAMES.map((name) => [name, []])),
    ...snapshot.collections,
  };

  for (const { version, tables, adds: added } of migrations) {
    if (version <= fromVersion) continue;
    const adds = typeof added === 'function' ? added(collections) : added;
    collections = Object.fromEntries(
      Object.entries(collections).map(([name, records]) => {
        const upgrade = tables[name as TableName];
        const upgraded = upgrade ? (records.map(upgrade) as typeof records) : records;
        return [
          name,
          addMissing<{ id: string }>(upgraded, adds?.collections[name as CollectionName]),
        ];
      }),
    ) as unknown as WorkspaceCollections;
    if (tables.documents) documents = documents.map(tables.documents) as typeof documents;
    documents = addMissing(documents, adds?.documents);
    if (tables.drawings) drawings = drawings.map(tables.drawings) as typeof drawings;
    if (tables.attachments) attachments = attachments.map(tables.attachments) as typeof attachments;
  }
  return { collections, documents, drawings, attachments };
}
