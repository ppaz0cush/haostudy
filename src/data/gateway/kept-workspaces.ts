import type { Table } from 'dexie';
import { nowIso, type Id } from '@/domain';
import { applyChanges } from '../merge';
import {
  currentSchemaVersion,
  migrateChange,
  migrateSnapshot,
  type Migration,
} from '../migrations';
import type { KeptWorkspace, UnsavedChange, WorkspaceSnapshot } from './types';

/**
 * Workspaces that were put aside. They live among the single records of the database, so that no
 * version of the app needs a table for them: a small record for the list, the content, and changes
 * that arrived late. All functions must be called inside of a transaction.
 */
const INFO = 'kept:';
const CONTENT = 'kept-content:';
const LATE = 'kept-late:';

/** Copies from before an update are made without being asked for, so they do not stay forever. */
const UPGRADED_LIMIT = 5;
const UPGRADED_MIN_AGE = 30 * 24 * 60 * 60_000;

interface Late {
  batches: { schemaVersion: number; changes: readonly UnsavedChange[] }[];
}

/** A database, or a transaction on it. */
export interface Storage {
  table: (name: string) => Table;
}

const read = async <T>(storage: Storage, key: string): Promise<T | undefined> =>
  storage.table('meta').get(key);

/** Latest first. The content is not read, because it can be large. */
export async function listKept(storage: Storage): Promise<KeptWorkspace[]> {
  const records: ({ key: string } & KeptWorkspace)[] = await storage
    .table('meta')
    .where('key')
    .startsWith(INFO)
    .toArray();
  return records
    .map((record) => {
      const { key: _, ...info } = record;
      return info;
    })
    .toSorted((a, b) => b.at.localeCompare(a.at));
}

export async function keepWorkspace(
  storage: Storage,
  info: Pick<KeptWorkspace, 'workspaceId' | 'reason' | 'schemaVersion'> & { at?: string },
  snapshot: WorkspaceSnapshot,
): Promise<void> {
  const { concepts, questions, boards } = snapshot.collections;
  const counts = {
    concepts: concepts.length,
    questions: questions.length,
    boards: boards.length,
  };
  const others = await listKept(storage);
  const id = crypto.randomUUID();
  // The order must be certain, also for several within a millisecond.
  const earliest = others[0] ? new Date(Date.parse(others[0].at) + 1).toISOString() : '';
  const at = info.at ?? (nowIso() > earliest ? nowIso() : earliest);
  await storage.table('meta').bulkPut([
    { ...info, id, at, counts, key: INFO + id },
    { key: CONTENT + id, snapshot },
  ]);
  if (info.reason === 'replaced') return;
  const outdated = others
    .filter(({ reason }) => reason === 'upgraded')
    .slice(UPGRADED_LIMIT - 1)
    .filter((kept) => Date.now() - Date.parse(kept.at) > UPGRADED_MIN_AGE);
  for (const kept of outdated) await removeKept(storage, kept.id);
}

export const removeKept = (storage: Storage, id: string): Promise<void> =>
  storage.table('meta').bulkDelete([INFO + id, CONTENT + id, LATE + id]);

/** Late changes are stored beside a workspace: it may be the only one of its version. */
export async function addLateChanges(
  storage: Storage,
  workspaceId: string,
  changes: readonly UnsavedChange[],
  schemaVersion: number,
): Promise<boolean> {
  const kept = (await listKept(storage)).find(
    (candidate) => candidate.reason === 'replaced' && candidate.workspaceId === workspaceId,
  );
  if (!kept) return false;
  if (changes.length === 0) return true;
  const { batches = [] } = (await read<Late>(storage, LATE + kept.id)) ?? {};
  await storage
    .table('meta')
    .put({ key: LATE + kept.id, batches: [...batches, { schemaVersion, changes }] });
  return true;
}

/** A kept workspace with its files and late changes, as it is or in the current version. */
export async function readKeptWorkspace(
  storage: Storage,
  id: string,
  migrations: readonly Migration[],
  upgrade: boolean,
): Promise<{ info: KeptWorkspace; snapshot: WorkspaceSnapshot; schemaVersion: number }> {
  const info = await read<KeptWorkspace>(storage, INFO + id);
  const content = await read<{ snapshot: WorkspaceSnapshot }>(storage, CONTENT + id);
  if (!info || !content) throw new Error('This data is no longer stored');
  const snapshot = await addMissingFiles(storage, content.snapshot);
  const { batches = [] } = (await read<Late>(storage, LATE + id)) ?? {};
  // Late changes were made with a newer version than the workspace, and need it in that version.
  if (!upgrade && batches.length === 0)
    return { info, snapshot, schemaVersion: info.schemaVersion };
  return {
    info,
    schemaVersion: currentSchemaVersion(migrations),
    snapshot: applyChanges(
      migrateSnapshot(snapshot, info.schemaVersion, migrations),
      batches.flatMap(({ schemaVersion, changes }) =>
        changes.map((change) => migrateChange(change, schemaVersion, migrations)),
      ),
    ),
  };
}

/** Looks for ids in the text, because records of an old version can have any shape. */
const fileIdsIn = ({ documents, drawings }: WorkspaceSnapshot): Set<Id> =>
  new Set(JSON.stringify([documents, drawings]).match(/\batt_[\w-]+/g));

/**
 * Files never change, so a copy from before an update is made without them: a full disk or a single
 * unreadable image would otherwise prevent the update, and with it every start of the app.
 */
async function addMissingFiles(
  storage: Storage,
  snapshot: WorkspaceSnapshot,
): Promise<WorkspaceSnapshot> {
  const missing = fileIdsIn(snapshot);
  const attachments = [...snapshot.attachments];
  const take = (files: WorkspaceSnapshot['attachments']) => {
    for (const file of files) if (missing.delete(file.id)) attachments.push(file);
  };
  for (const { id } of attachments) missing.delete(id);
  if (missing.size > 0) take(await storage.table('attachments').toArray());
  for (const { id } of missing.size > 0 ? await listKept(storage) : []) {
    const other = await read<{ snapshot: WorkspaceSnapshot }>(storage, CONTENT + id);
    take(other?.snapshot.attachments ?? []);
  }
  return { ...snapshot, attachments };
}

/** Cleaning up must not delete these. */
export async function listKeptFileIds(storage: Storage): Promise<Set<Id>> {
  const ids = new Set<Id>();
  for (const { id, reason } of await listKept(storage)) {
    if (reason !== 'upgraded') continue;
    const content = await read<{ snapshot: WorkspaceSnapshot }>(storage, CONTENT + id);
    if (content) for (const fileId of fileIdsIn(content.snapshot)) ids.add(fileId);
  }
  return ids;
}
