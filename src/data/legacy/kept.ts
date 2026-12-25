import {
  migrateChange,
  migrateSnapshot,
  type WorkspaceSize,
  type WorkspaceSnapshot,
} from '@/contract';
import type { Attachment, Id, IsoDateTime } from '@/domain';
import type { UnsavedChange } from '../gateway/types';
import { idsIn } from '../ids-in';
import { applyChanges } from '../merge';
import type { LegacyDatabase } from './database';

/** Data that an earlier version had put aside: when it was replaced, or as a copy from before an update. */
export interface LegacyKept {
  id: string;
  at: IsoDateTime;
  reason: 'replaced' | 'upgraded';
  counts: WorkspaceSize;
}
interface Info extends LegacyKept {
  schemaVersion: number;
}

/** Each consisted of a small record for the list, its content, late changes, and files left by others. */
const INFO = 'kept:';
const CONTENT = 'kept-content:';
const LATE = 'kept-late:';
const FILES = 'kept-files:';
/** The very first version could only keep one. */
const PREVIOUS = 'previous';

/** Latest first. */
export function listKept({ meta }: LegacyDatabase): LegacyKept[] {
  const listed = [...meta].flatMap(([key, record]) =>
    key.startsWith(INFO) ? [record as unknown as Info] : [],
  );
  const previous = meta.get(PREVIOUS) as { snapshot: WorkspaceSnapshot } | undefined;
  if (previous) {
    const { concepts, questions, boards } = previous.snapshot.collections;
    const at = (meta.get('workspace')?.replacedAt as string | null | undefined) ?? '';
    const [counts] = [
      {
        concepts: concepts?.length ?? 0,
        questions: questions?.length ?? 0,
        boards: boards?.length ?? 0,
      },
    ];
    listed.push({ id: PREVIOUS, at, reason: 'replaced', counts, schemaVersion: 1 });
  }
  return listed
    .map(({ id, at, reason, counts }) => ({ id, at, reason, counts }))
    .toSorted((a, b) => b.at.localeCompare(a.at));
}

/** One of them in the current version, with its files, and with changes that arrived late. */
export function readKept(
  database: LegacyDatabase,
  id: string,
): { snapshot: WorkspaceSnapshot; misfits: number } {
  const { meta } = database;
  const info = (id === PREVIOUS ? meta.get(PREVIOUS) : meta.get(INFO + id)) as Info | undefined;
  const { snapshot } = ((id === PREVIOUS ? info : meta.get(CONTENT + id)) ?? {}) as {
    snapshot?: WorkspaceSnapshot;
  };
  if (!info || !snapshot) throw new Error('This data is no longer stored');
  const attachments = [...snapshot.attachments, ...findFiles(database, id, info.at, snapshot)];
  const late = (meta.get(LATE + id)?.batches ?? []) as {
    schemaVersion: number;
    changes: UnsavedChange[];
  }[];
  let misfits = 0;
  return {
    snapshot: applyChanges(
      migrateSnapshot({ ...snapshot, attachments }, info.schemaVersion),
      late.flatMap(({ schemaVersion, changes }) =>
        changes.map((change) => migrateChange(change, schemaVersion)),
      ),
      () => misfits++,
    ),
    misfits,
  };
}

/** Copies from before an update were made without files, to save space. Others still have them. */
function findFiles(
  { meta, tables }: LegacyDatabase,
  id: string,
  at: string | undefined,
  { documents, drawings, attachments }: WorkspaceSnapshot,
): Attachment[] {
  const missing = idsIn(['file'], [documents, drawings ?? []]);
  for (const file of attachments) missing.delete(file.id);
  const filesOf = (key: string) => {
    const record = meta.get(key) as
      { attachments?: Attachment[]; snapshot?: WorkspaceSnapshot } | undefined;
    return record?.attachments ?? record?.snapshot?.attachments ?? [];
  };
  const others = [...meta.values()]
    .flatMap((record) => (String(record.key).startsWith(INFO) ? [record as unknown as Info] : []))
    .toSorted(
      (a, b) => Number(a.at < (at ?? '')) - Number(b.at < (at ?? '')) || a.at.localeCompare(b.at),
    );
  const sources = [
    filesOf(FILES + id),
    (tables.attachments ?? []) as unknown as Attachment[],
    ...others.flatMap((other) => [filesOf(CONTENT + other.id), filesOf(FILES + other.id)]),
  ];
  const found = new Map<Id, Attachment>();
  for (const file of sources.flat()) {
    if (missing.has(file.id) && !found.has(file.id)) found.set(file.id, file);
  }
  return [...found.values()];
}
