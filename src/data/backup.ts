import { z } from 'zod';
import {
  COLLECTION_NAMES,
  nowIso,
  type Attachment,
  type CollectionName,
  type IsoDateTime,
} from '@/domain';
import type { WorkspaceCollections, WorkspaceSnapshot } from './gateway/types';
import { currentSchemaVersion, migrateSnapshot } from './migrations';
import { getGateway } from './persistence';
import { COLLECTION_SCHEMAS, documentSchema, drawingSchema } from './schemas';
import { currentSnapshot } from './snapshot';
import { createZip, isZip, openZip, type ZipEntry } from './zip';

const APP = 'haostudy';
const DATA_PATH = 'data.json';

const records = z.array(z.looseObject({ id: z.string() }));
const attachment = { id: z.string(), name: z.string(), mimeType: z.string(), size: z.number() };
const content = {
  app: z.literal(APP),
  schemaVersion: z.number(),
  exportedAt: z.string(),
  collections: z.record(z.string(), records),
  documents: records,
  /** Since data version 2. */
  drawings: records.default([]),
};
/** An archive with the records in one file and every image as a file of its own. */
const archive = z.object({
  ...content,
  attachments: z.array(z.object({ ...attachment, createdAt: z.string(), path: z.string() })),
});
/** Until December 2026, everything was one text. Such files must stay readable. */
const singleText = z.object({
  ...content,
  attachments: z.array(z.object({ ...attachment, createdAt: z.string(), data: z.string() })),
});

export interface Backup {
  file: Blob;
  /** Why it cannot be restored. It is still worth keeping, because it can be repaired. */
  problem: string | null;
  /** Names of files that cannot be read any more. The rest is complete. */
  missingFiles: string[];
}

/** Everything, including changes that are not saved yet. Changes after `at` are not part of it. */
export async function createBackup(): Promise<Backup & { at: IsoDateTime }> {
  const at = nowIso();
  let failures = 0;
  const snapshot = await currentSnapshot(() => failures++);
  return { ...(await createChecked(snapshot, currentSchemaVersion(), misfits(failures))), at };
}

/** Data that was put aside, in the version it was put aside in. */
export async function createBackupOfKept(keptId: string): Promise<Backup> {
  const { snapshot, schemaVersion, isComplete } = await getGateway().readKept(keptId);
  const problems = isComplete ? [] : ['The changes that were made last are not in it'];
  return createChecked(snapshot, schemaVersion, problems);
}

/** Restores it on trial: a backup that turns out to be useless when it is needed is worse than none. */
async function createChecked(
  snapshot: WorkspaceSnapshot,
  schemaVersion: number,
  problems: readonly string[],
): Promise<Backup> {
  const { file, missingFiles } = await writeBackup(snapshot, schemaVersion);
  const trial = await tryToRestore(file);
  return {
    file,
    problem: [...problems, ...trial.problems].join('. ') || null,
    // Restoring notices those that were left out as well.
    missingFiles: trial.problems.length === 0 ? trial.missingFiles : missingFiles,
  };
}

export async function tryToRestore(
  file: Blob,
): Promise<{ problems: string[]; missingFiles: string[] }> {
  try {
    return { problems: [], missingFiles: (await readBackup(file)).missingFiles };
  } catch (error) {
    return { problems: [error instanceof Error ? error.message : String(error)], missingFiles: [] };
  }
}

/** What to say about changes that `applyChanges` had to leave out. */
export const misfits = (count: number): string[] =>
  count === 0
    ? []
    : [
        `${count} unsaved ${count === 1 ? 'change does' : 'changes do'} not fit to the stored data, which is damaged there`,
      ];

/** The backup file for data of any version. */
export async function writeBackup(
  { collections, documents, drawings, attachments }: WorkspaceSnapshot,
  schemaVersion: number,
  extraFiles: readonly ZipEntry[] = [],
): Promise<Pick<Backup, 'file' | 'missingFiles'>> {
  const files = attachments.map(({ blob, ...entry }) => {
    const extension = /\.\w{1,8}$/.exec(entry.name)?.[0] ?? '';
    return { entry: { ...entry, path: `files/${entry.id}${extension}` }, blob };
  });
  const data = {
    app: APP,
    schemaVersion,
    exportedAt: nowIso(),
    collections,
    documents,
    drawings,
    attachments: files.map(({ entry }) => entry),
  };
  const { file, skipped } = await createZip([
    { path: DATA_PATH, content: new Blob([JSON.stringify(data)]), compress: true },
    ...files.map(({ entry, blob }) => ({ path: entry.path, content: blob })),
    ...extraFiles,
  ]);
  if (skipped.includes(DATA_PATH)) throw new Error('There is not enough memory for the backup');
  const missingFiles = data.attachments
    .filter(({ path }) => skipped.includes(path))
    .map(({ name }) => name);
  return { file, missingFiles };
}

export interface RestoredBackup extends WorkspaceSnapshot {
  /** Names of files that are damaged or were not readable any more. The rest is worth restoring. */
  missingFiles: string[];
}

/** Reads and checks a backup of this or any earlier version. Throws a readable error. */
export async function readBackup(backup: Blob): Promise<RestoredBackup> {
  const { data, attachments, missingFiles } = (await isZip(backup))
    ? await readArchive(backup)
    : await readSingleText(backup);
  if (data.schemaVersion > currentSchemaVersion()) {
    throw new Error('This backup was made by a newer version of HaoStudy.');
  }
  const migrated = migrateSnapshot(
    {
      collections: data.collections as unknown as WorkspaceCollections,
      documents: data.documents as unknown as WorkspaceSnapshot['documents'],
      drawings: data.drawings as unknown as WorkspaceSnapshot['drawings'],
      attachments,
    },
    data.schemaVersion,
  );
  return {
    collections: Object.fromEntries(
      COLLECTION_NAMES.map((name) => [name, check(name, migrated.collections[name])]),
    ) as unknown as WorkspaceCollections,
    documents: checkAll('documents', documentSchema, migrated.documents),
    drawings: checkAll('drawings', drawingSchema, migrated.drawings),
    attachments: migrated.attachments,
    missingFiles,
  };
}

async function readArchive(backup: Blob) {
  const files = await openZip(backup).catch(() => {
    throw new Error('This backup is damaged or was not downloaded completely.');
  });
  // Most programs that pack an unpacked backup again put its folder into the archive.
  const dataPath = [...files.keys()].find((path) => `/${path}`.endsWith(`/${DATA_PATH}`));
  if (!dataPath) throw notABackup();
  const folder = dataPath.slice(0, -DATA_PATH.length);
  const data = parse(archive, await (await files.get(dataPath)!()).text());
  const attachments: Attachment[] = [];
  const missingFiles: string[] = [];
  for (const { path, ...entry } of data.attachments) {
    const blob = await files
      .get(folder + path)?.()
      .catch(() => undefined);
    if (blob) attachments.push({ ...entry, blob: blob.slice(0, blob.size, entry.mimeType) });
    else missingFiles.push(entry.name);
  }
  return { data, attachments, missingFiles };
}

async function readSingleText(backup: Blob) {
  const data = parse(z.union([singleText, archive]), await backup.text());
  const attachments: Attachment[] = [];
  const missingFiles: string[] = [];
  for (const entry of data.attachments) {
    if ('data' in entry) {
      const { data: base64, ...file } = entry;
      const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
      attachments.push({ ...file, blob: new Blob([bytes], { type: file.mimeType }) });
      // The user has taken only the records out of an archive.
    } else missingFiles.push(entry.name);
  }
  return { data, attachments, missingFiles };
}

const notABackup = () => new Error('This file is not a HaoStudy backup.');

function parse<T>(schema: z.ZodType<T>, text: string): T {
  try {
    return schema.parse(JSON.parse(text));
  } catch {
    throw notABackup();
  }
}

const check = (name: CollectionName, list: unknown[]): unknown[] =>
  checkAll(name, COLLECTION_SCHEMAS[name] as z.ZodType, list);

function checkAll<T>(name: string, schema: z.ZodType<T>, list: unknown[]): T[] {
  return list.map((record, index) => {
    const result = schema.safeParse(record);
    if (result.success) return result.data;
    const issue = result.error.issues[0];
    throw new Error(
      `The backup is damaged: ${name} #${index + 1}, ${issue?.path.join('.')}: ${issue?.message}`,
    );
  });
}
