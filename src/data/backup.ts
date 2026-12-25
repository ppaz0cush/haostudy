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
  /** Later changes are not part of it. */
  at: IsoDateTime;
  /** Why it cannot be restored. It is still worth keeping, because it can be repaired. */
  problem: string | null;
  /** Names of files that cannot be read any more. The rest is complete. */
  missingFiles: string[];
}

/**
 * Everything, including changes that are not saved yet. It is restored on trial, because a backup
 * that turns out to be useless when it is needed is worse than none.
 */
export async function createBackup(): Promise<Backup> {
  const at = nowIso();
  const file = await writeBackup(await currentSnapshot(), currentSchemaVersion());
  try {
    const { missingFiles } = await readBackup(file);
    return { file, at, problem: null, missingFiles };
  } catch (error) {
    const problem = error instanceof Error ? error.message : String(error);
    return { file, at, problem, missingFiles: [] };
  }
}

/** Data that was put aside, in the version it was put aside in. */
export async function createBackupOfKept(keptId: string): Promise<Blob> {
  const { snapshot, schemaVersion } = await getGateway().readKept(keptId);
  return writeBackup(snapshot, schemaVersion);
}

/** The backup file for data of any version. */
export async function writeBackup(
  { collections, documents, drawings, attachments }: WorkspaceSnapshot,
  schemaVersion: number,
  extraFiles: readonly ZipEntry[] = [],
): Promise<Blob> {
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
  return createZip([
    { path: DATA_PATH, content: new Blob([JSON.stringify(data)]), compress: true },
    ...files.map(({ entry, blob }) => ({ path: entry.path, content: blob })),
    ...extraFiles,
  ]);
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
      collections: {
        ...Object.fromEntries(COLLECTION_NAMES.map((name) => [name, []])),
        ...data.collections,
      } as unknown as WorkspaceCollections,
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
  const read = files.get(DATA_PATH);
  if (!read) throw notABackup();
  const data = parse(archive, await (await read()).text());
  const attachments: Attachment[] = [];
  const missingFiles: string[] = [];
  for (const { path, ...entry } of data.attachments) {
    const blob = await files
      .get(path)?.()
      .catch(() => undefined);
    if (blob) attachments.push({ ...entry, blob: blob.slice(0, blob.size, entry.mimeType) });
    else missingFiles.push(entry.name);
  }
  return { data, attachments, missingFiles };
}

async function readSingleText(backup: Blob) {
  const data = parse(singleText, await backup.text());
  const attachments = data.attachments.map(({ data: base64, ...entry }): Attachment => {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    return { ...entry, blob: new Blob([bytes], { type: entry.mimeType }) };
  });
  return { data, attachments, missingFiles: [] };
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
