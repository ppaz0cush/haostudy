import type { Table } from 'dexie';
import { nowIso, type Attachment, type Id } from '@/domain';
import { idsIn } from '../ids-in';
import { applyChanges } from '../merge';
import {
  currentSchemaVersion,
  migrateChange,
  migrateSnapshot,
  type Migration,
  type WorkspaceSnapshot,
} from '@/contract';
import type { KeptWorkspace, UnsavedChange } from './types';

/**
 * Workspaces that were put aside. They live among the single records of the database, so that no
 * version of the app needs a table for them: a small record for the list, the content, changes that
 * arrived late, and files that were left to it by another one. All functions must be called inside
 * of a transaction.
 */
const INFO = 'kept:';
const CONTENT = 'kept-content:';
const LATE = 'kept-late:';
const FILES = 'kept-files:';

/** Copies from before an update are made without being asked for, so they do not stay forever. */
const UPGRADED_LIMIT = 5;
const UPGRADED_MIN_AGE = 30 * 24 * 60 * 60_000;

interface Content {
  snapshot: WorkspaceSnapshot;
}
interface Late {
  batches: { schemaVersion: number; changes: readonly UnsavedChange[] }[];
}
interface Files {
  attachments: readonly Attachment[];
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
  storage.table('meta').bulkDelete([INFO, CONTENT, LATE, FILES].map((prefix) => prefix + id));

/** Removes one for good, and leaves its files to those that would lose them. */
export async function deleteKept(
  storage: Storage,
  id: string,
  migrations: readonly Migration[],
): Promise<void> {
  const own = (await read<Content>(storage, CONTENT + id))?.snapshot.attachments ?? [];
  const inherited = (await read<Files>(storage, FILES + id))?.attachments ?? [];
  const lent = new Set([...own, ...inherited].map((file) => file.id));
  const kept = await listKept(storage);
  for (const info of lent.size > 0 ? kept : []) {
    if (info.id === id || info.reason !== 'upgraded') continue;
    const content = await read<Content>(storage, CONTENT + info.id);
    if (!content) continue;
    const needed = fileIdsIn(content.snapshot).filter((fileId) => lent.has(fileId));
    const found = await findFiles(storage, kept, info, needed, migrations);
    const left = found.filter(({ lender }) => lender === id).map(({ file }) => file);
    if (left.length === 0) continue;
    const { attachments = [] } = (await read<Files>(storage, FILES + info.id)) ?? {};
    await storage
      .table('meta')
      .put({ key: FILES + info.id, attachments: [...attachments, ...left] });
  }
  await removeKept(storage, id);
}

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

/**
 * A kept workspace with its files and late changes, as it is or in the current version. It is not
 * complete when late changes were left out, because they did not fit to a damaged record or could not
 * be brought into the same version.
 */
export async function readKeptWorkspace(
  storage: Storage,
  id: string,
  migrations: readonly Migration[],
  upgrade: boolean,
): Promise<{
  info: KeptWorkspace;
  snapshot: WorkspaceSnapshot;
  schemaVersion: number;
  isComplete: boolean;
}> {
  const info = await read<KeptWorkspace>(storage, INFO + id);
  const content = await read<Content>(storage, CONTENT + id);
  if (!info || !content) throw new Error('This data is no longer stored');
  const kept = await listKept(storage);
  const found = await findFiles(storage, kept, info, fileIdsIn(content.snapshot), migrations);
  const attachments = [...content.snapshot.attachments, ...found.map(({ file }) => file)];
  const snapshot = { ...content.snapshot, attachments };
  const { batches = [] } = (await read<Late>(storage, LATE + id)) ?? {};
  // Late changes were made with a newer version than the workspace, and need it in that version.
  const unchanged = { info, snapshot, schemaVersion: info.schemaVersion };
  if (!upgrade && batches.length === 0) return { ...unchanged, isComplete: true };
  let isComplete = true;
  try {
    const complete = applyChanges(
      migrateSnapshot(snapshot, info.schemaVersion, migrations),
      batches.flatMap(({ schemaVersion, changes }) =>
        changes.map((change) => migrateChange(change, schemaVersion, migrations)),
      ),
      () => (isComplete = false),
    );
    return {
      info,
      snapshot: complete,
      schemaVersion: currentSchemaVersion(migrations),
      isComplete,
    };
  } catch (error) {
    // It cannot be brought back with this version, but everything else is worth downloading.
    if (upgrade) throw error;
    return { ...unchanged, isComplete: false };
  }
}

/** The files that a workspace refers to without having them. */
const fileIdsIn = ({ documents, drawings, attachments }: WorkspaceSnapshot): Id[] => {
  const ids = idsIn(['file'], [documents, drawings]);
  for (const { id } of attachments) ids.delete(id);
  return [...ids];
};

/**
 * Finds files that a workspace refers to without having them. A copy from before an update is made
 * without files, which never change: a full disk or a single unreadable image would otherwise prevent
 * the update, and with it every start of the app. `lender` is the kept workspace that has the file.
 *
 * It only awaits requests, and takes the list instead of asking for it: Dexie loses its transaction when
 * several async functions end one after the other.
 */
async function findFiles(
  storage: Storage,
  kept: readonly KeptWorkspace[],
  info: KeptWorkspace,
  ids: readonly Id[],
  migrations: readonly Migration[],
): Promise<{ file: Attachment; lender?: string }[]> {
  const missing = new Set(ids);
  const found: { file: Attachment; lender?: string }[] = [];
  const take = (files: readonly Attachment[] = [], lender?: string) => {
    for (const file of files) {
      if (missing.delete(file.id)) found.push({ file, ...(lender ? { lender } : {}) });
    }
  };
  const current = () => storage.table('attachments').toArray();

  take((await read<Files>(storage, FILES + info.id))?.attachments);
  const isOutdated = migrations.some(
    ({ version, tables }) => version > info.schemaVersion && tables.attachments,
  );
  if (!isOutdated && missing.size > 0) take(await current());
  // The earliest one after this has them in the form that this version knows. One before it only has
  // them when the clock was wrong.
  const later = kept.filter(({ at }) => at > info.at).toReversed();
  for (const { id } of [...later, ...kept.filter(({ at }) => at < info.at)]) {
    if (missing.size === 0) break;
    take((await read<Content>(storage, CONTENT + id))?.snapshot.attachments, id);
    take((await read<Files>(storage, FILES + id))?.attachments, id);
  }
  if (missing.size > 0) take(await current());
  return found;
}

/** Cleaning up must not delete these. */
export async function listKeptFileIds(storage: Storage): Promise<Set<Id>> {
  const ids = new Set<Id>();
  for (const { id, reason } of await listKept(storage)) {
    if (reason !== 'upgraded') continue;
    const content = await read<Content>(storage, CONTENT + id);
    if (content) for (const fileId of fileIdsIn(content.snapshot)) ids.add(fileId);
  }
  return ids;
}
