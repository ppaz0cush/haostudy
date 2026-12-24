import type { TableName, WorkspaceSnapshot } from './gateway/types';

export interface Migration {
  /** The schema version that this migration produces. */
  version: number;
  description: string;
  /** Turns one stored record of the previous version into the new shape. */
  // Old shapes are by definition not described by the current types.
  // oxlint-disable-next-line typescript/no-explicit-any
  tables: Partial<Record<TableName, (record: any) => unknown>>;
}

/**
 * Append-only. Each entry upgrades both the browser database and backup files, so data written
 * by any earlier version stays readable. Version 1 is the initial schema.
 *
 * Example: { version: 2, description: 'Concepts have aliases',
 *            tables: { concepts: (concept) => ({ ...concept, aliases: [] }) } }
 */
export const MIGRATIONS: readonly Migration[] = [];

export const INITIAL_SCHEMA_VERSION = 1;

export const currentSchemaVersion = (migrations: readonly Migration[] = MIGRATIONS): number =>
  migrations.at(-1)?.version ?? INITIAL_SCHEMA_VERSION;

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

export function migrateSnapshot(
  snapshot: WorkspaceSnapshot,
  fromVersion: number,
  migrations: readonly Migration[] = MIGRATIONS,
): WorkspaceSnapshot {
  let { collections, documents, attachments } = snapshot;
  for (const { version, tables } of migrations) {
    if (version <= fromVersion) continue;
    collections = Object.fromEntries(
      Object.entries(collections).map(([name, records]) => {
        const upgrade = tables[name as TableName];
        return [name, upgrade ? (records as unknown[]).map(upgrade) : records];
      }),
    ) as typeof collections;
    if (tables.documents) documents = documents.map(tables.documents) as typeof documents;
    if (tables.attachments) attachments = attachments.map(tables.attachments) as typeof attachments;
  }
  return { collections, documents, attachments };
}
