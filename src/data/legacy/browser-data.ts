import type { z } from 'zod';
import {
  COLLECTION_SCHEMAS,
  currentSchemaVersion,
  documentSchema,
  drawingSchema,
  migrateChange,
  migrateSnapshot,
  type TableName,
  type WorkspaceSize,
  type WorkspaceSnapshot,
} from '@/contract';
import { COLLECTION_NAMES, type Attachment, type IsoDateTime } from '@/domain';
import { misfits, writeBackup, type Backup } from '../backup';
import { fitSnapshot } from '../fit-snapshot';
import type { UnsavedChange } from '../gateway/types';
import { applyChanges, fingerprint } from '../merge';
import { LEGACY_DATABASE, readLegacyDatabase, type LegacyDatabase, type Rows } from './database';
import { listKept, readKept, type LegacyKept } from './kept';

export type { LegacyKept } from './kept';

/** What earlier versions have stored in this browser. */
export interface BrowserData {
  counts: WorkspaceSize & { documents: number; files: number };
  /** When something was changed last. */
  changedAt: IsoDateTime | null;
  /** Earlier data that was put aside. It is not part of the import, and can be downloaded. */
  kept: LegacyKept[];
}

export interface PreparedData {
  snapshot: WorkspaceSnapshot;
  /** Names this data, to notice when it is imported a second time. */
  source: string;
  /** What had to be changed or left out, in words for the user. The original stays as it is. */
  notes: string[];
}

/** Where versions until December 2026 wrote changes down that were not stored yet. */
const JOURNAL = 'haostudy:unsaved:';
interface Journal {
  version: number;
  workspaceId?: string;
  entries: UnsavedChange[];
}

/** Null when there is nothing. */
export async function findBrowserData(name = LEGACY_DATABASE): Promise<BrowserData | null> {
  const database = await readLegacyDatabase(name);
  if (!database) return null;
  const { tables } = database;
  const dates = Object.values(tables).flatMap((rows) =>
    rows.map(({ updatedAt, reviewedAt }) => String(updatedAt ?? reviewedAt ?? '')),
  );
  const changedAt = dates.reduce((latest, date) => (date > latest ? date : latest), '');
  const count = (table: TableName) => tables[table]?.length ?? 0;
  const counts = {
    concepts: count('concepts'),
    questions: count('questions'),
    boards: count('boards'),
    documents: count('documents'),
    files: count('attachments'),
  };
  const kept = listKept(database);
  const isEmpty = Object.values(counts).every((number) => number === 0) && kept.length === 0;
  return isEmpty ? null : { counts, changedAt: changedAt || null, kept };
}

/** Everything in the current form, with what was not saved yet, and as the server can store it. */
export async function prepareBrowserData(name = LEGACY_DATABASE): Promise<PreparedData> {
  const database = await requireDatabase(name);
  const { version, tables, meta, unreadable } = database;
  if (version > currentSchemaVersion()) {
    throw new Error('This data was last used with a newer version of HaoStudy');
  }
  const { snapshot: complete, failures } = withUnsaved(database);
  const damaged: string[] = [];
  const check = <T>(table: TableName, schema: z.ZodType, records: readonly unknown[]): T[] =>
    records.flatMap((record) => {
      const result = schema.safeParse(record);
      if (result.success) return [result.data as T];
      const { id, title, name: label } = record as Record<string, unknown>;
      damaged.push(`${table} “${String(title ?? label ?? id)}”`);
      return [];
    });
  const checked: WorkspaceSnapshot = {
    collections: Object.fromEntries(
      COLLECTION_NAMES.map((table) => [
        table,
        check(table, COLLECTION_SCHEMAS[table] as z.ZodType, complete.collections[table]),
      ]),
    ) as unknown as WorkspaceSnapshot['collections'],
    documents: check('documents', documentSchema, complete.documents),
    drawings: check('drawings', drawingSchema, complete.drawings),
    attachments: await readable(complete.attachments, damaged),
  };
  const { snapshot, repairs } = fitSnapshot(checked);
  const workspaceId = meta.get('workspace')?.id;
  return {
    snapshot,
    source: `browser:${String(workspaceId ?? `${name} ${tables.concepts?.length ?? 0}`)}`,
    notes: [
      ...unreadable.map((table) => `The browser could not read ${table}`),
      ...damaged.map((record) => `Damaged and left out: ${record}`),
      ...misfits(failures),
      ...repairs,
    ],
  };
}

/** Everything as a backup file, exactly as it is stored: nothing is checked, repaired or left out. */
export async function exportBrowserData(name = LEGACY_DATABASE): Promise<Backup> {
  const database = await requireDatabase(name);
  const { snapshot, failures } = withUnsaved(database, database.version);
  const unsaved = readJournals().map(({ text }, index) => ({
    path: `unsaved/${index + 1}.json`,
    content: new Blob([text]),
  }));
  const { file, missingFiles } = await writeBackup(snapshot, database.version, unsaved);
  const problems = [
    ...database.unreadable.map((table) => `The browser could not read ${table}`),
    ...misfits(failures),
  ];
  return { file, problem: problems.join('. ') || null, missingFiles };
}

/** Earlier data that was put aside, as a backup file. */
export async function exportKeptBrowserData(
  keptId: string,
  name = LEGACY_DATABASE,
): Promise<Backup> {
  const { snapshot, misfits: count } = readKept(await requireDatabase(name), keptId);
  const { file, missingFiles } = await writeBackup(snapshot, currentSchemaVersion());
  return { file, problem: misfits(count).join('. ') || null, missingFiles };
}

async function requireDatabase(name: string): Promise<LegacyDatabase> {
  const database = await readLegacyDatabase(name);
  if (!database) throw new Error('There is no data from earlier versions in this browser');
  return database;
}

/** The stored records with the changes that earlier versions could not store, in the given version. */
function withUnsaved(
  { version, tables, meta }: LegacyDatabase,
  target = currentSchemaVersion(),
): { snapshot: WorkspaceSnapshot; failures: number } {
  const rowsOf = (table: TableName): Rows => tables[table] ?? [];
  const stored = {
    collections: Object.fromEntries(COLLECTION_NAMES.map((table) => [table, rowsOf(table)])),
    documents: rowsOf('documents'),
    drawings: rowsOf('drawings'),
    attachments: rowsOf('attachments'),
  } as unknown as WorkspaceSnapshot;
  const upgraded = target > version ? migrateSnapshot(stored, version) : stored;
  const records = new Map<string, object>(
    [
      ...Object.values(upgraded.collections).flat(),
      ...upgraded.documents,
      ...upgraded.drawings,
    ].map((record) => [record.id, record]),
  );
  const workspaceId = meta.get('workspace')?.id;
  const changes = readJournals().flatMap(({ text }): UnsavedChange[] => {
    try {
      const journal = JSON.parse(text) as Journal;
      if ((journal.workspaceId ?? workspaceId) !== workspaceId) return [];
      return journal.entries.map((entry) => {
        const change = target > version ? migrateChange(entry, journal.version) : entry;
        // Those versions recognized a stored state of the same change by its content.
        const found = records.get(change.id);
        const isOwn = found && change.sent?.includes(fingerprint(found));
        return isOwn ? { ...change, base: found } : change;
      });
    } catch {
      return [];
    }
  });
  let failures = 0;
  const sorted = changes.toSorted((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  const snapshot = applyChanges(upgraded, sorted, () => failures++);
  return { snapshot, failures };
}

const readJournals = (): { key: string; text: string }[] =>
  Object.keys(localStorage)
    .filter((key) => key.startsWith(JOURNAL))
    .map((key) => ({ key, text: localStorage.getItem(key) ?? '' }));

/** The browser can lose the content of a file. That must not keep everything else from being imported. */
async function readable(files: readonly Attachment[], damaged: string[]): Promise<Attachment[]> {
  const result: Attachment[] = [];
  for (const file of files) {
    const content = await file.blob?.arrayBuffer().catch(() => null);
    if (content) {
      const { id, name, mimeType, createdAt } = file;
      const type = mimeType || 'application/octet-stream';
      const blob = new Blob([content], { type });
      result.push({ id, name, mimeType: type, size: blob.size, createdAt, blob });
    } else damaged.push(`file “${file.name}”`);
  }
  return result;
}
