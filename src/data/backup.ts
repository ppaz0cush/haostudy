import { z } from 'zod';
import {
  COLLECTION_NAMES,
  nowIso,
  SPACES,
  type Attachment,
  type CollectionName,
  type IsoDateTime,
  type Space,
} from '@/domain';
import {
  COLLECTION_SCHEMAS,
  currentSchemaVersion,
  documentSchema,
  drawingSchema,
  migrateSnapshot,
  settingsSchema,
  type Settings,
  type WorkspaceCollections,
  type WorkspaceSnapshot,
} from '@/contract';
import { SPACE } from '@/shared/config/space';
import type { CompleteSnapshot } from './gateway/types';
import { getGateway } from './persistence';
import { currentSettings } from './settings';
import { currentSnapshot } from './snapshot';
import { createZip, isZip, openZip, type ZipEntry } from './zip';

/** Who has made it. Each workspace has a name of its own, so that a version from before there was this one refuses it, instead of replacing everything with it. */
const APPS = {
  main: 'haostudy',
  draft: 'haostudy-draft',
  wiki: 'haostudy-wiki',
  tech: 'haostudy-tech',
  life: 'haostudy-life',
} as const satisfies Record<Space, string>;
const ORIGINS: Readonly<Record<Space, string>> = {
  main: 'the main workspace',
  draft: 'Draft',
  wiki: 'the Wiki',
  tech: 'Tech',
  life: 'Life',
};
const DATA_PATH = 'data.json';

const records = z.array(z.looseObject({ id: z.string() }));
const attachment = { id: z.string(), name: z.string(), mimeType: z.string(), size: z.number() };
const content = {
  app: z.enum(APPS),
  schemaVersion: z.number(),
  exportedAt: z.string(),
  collections: z.record(z.string(), records),
  documents: records,
  /** Since data version 2. */
  drawings: records.default([]),
  /** Since the server keeps them. One that is damaged must not keep the knowledge from being restored. */
  settings: z.record(z.string(), z.unknown()).catch({}),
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
  const problems = misfits(failures);
  const settings = await settingsOfApp().catch(() => {
    // Knowledge matters more than the theme.
    problems.push('Settings such as the theme could not be read');
    return {};
  });
  return { ...(await createChecked({ ...snapshot, settings }, problems)), at };
}

/** They are the same for all workspaces, and belong to the main one. Restoring another one must not change how that looks, or when it was backed up. */
const settingsOfApp = async (): Promise<Settings> => (SPACE === 'main' ? currentSettings() : {});

/** Data that was put aside. */
export const createBackupOfKept = async (keptId: string): Promise<Backup> =>
  createChecked(await getGateway().exportAll(keptId));

/** Restores it on trial: a backup that turns out to be useless when it is needed is worse than none. */
async function createChecked(
  { missingFiles: missing, ...snapshot }: CompleteSnapshot & Content,
  problems: readonly string[] = [],
): Promise<Backup> {
  const { file, missingFiles } = await writeBackup(snapshot, currentSchemaVersion());
  const trial = await tryToRestore(file);
  return {
    file,
    problem: [...problems, ...trial.problems].join('. ') || null,
    // Restoring notices those that were left out as well.
    missingFiles: [
      ...missing,
      ...(trial.problems.length === 0 ? trial.missingFiles : missingFiles),
    ],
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
const misfits = (count: number): string[] =>
  count === 0
    ? []
    : [
        `${count} unsaved ${count === 1 ? 'change does' : 'changes do'} not fit to the stored data, which is damaged there`,
      ];

type Content = WorkspaceSnapshot & {
  /** What the user has chosen. Missing for data that was put aside, because it does not belong to it. */
  settings?: Settings;
};

/** The backup file for data of any version. */
export async function writeBackup(
  { collections, documents, drawings, attachments, settings }: Content,
  schemaVersion: number,
  extraFiles: readonly ZipEntry[] = [],
): Promise<Pick<Backup, 'file' | 'missingFiles'>> {
  const files = attachments.map(({ blob, ...entry }) => {
    const extension = /\.\w{1,8}$/.exec(entry.name)?.[0] ?? '';
    return { entry: { ...entry, path: `files/${entry.id}${extension}` }, blob };
  });
  const data = {
    app: APPS[SPACE],
    schemaVersion,
    exportedAt: nowIso(),
    collections,
    documents,
    drawings,
    attachments: files.map(({ entry }) => entry),
    settings,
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
  settings: Settings;
  /** Names the content, to notice when the same is restored twice. */
  source: string;
}

/** Reads and checks a backup of this or any earlier version. Throws a readable error. */
export async function readBackup(backup: Blob): Promise<RestoredBackup> {
  const { data, attachments, missingFiles } = (await isZip(backup))
    ? await readArchive(backup)
    : await readSingleText(backup);
  if (data.schemaVersion > currentSchemaVersion()) {
    throw new Error('This backup was made by a newer version of HaoStudy.');
  }
  if (data.app !== APPS[SPACE]) {
    const origin = SPACES.find((space) => APPS[space] === data.app)!;
    throw new Error(`This backup is from ${ORIGINS[origin]}. Go there to restore it.`);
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
    settings: SPACE === 'main' ? settingsIn(data) : {},
    source: `backup:${data.exportedAt}`,
  };
}

const settingsIn = ({
  settings,
  exportedAt,
}: Pick<z.output<typeof archive>, 'settings' | 'exportedAt'>): Settings => ({
  ...Object.fromEntries(
    Object.entries(settings).filter(
      ([name, value]) => settingsSchema.safeParse({ [name]: value }).success,
    ),
  ),
  // The file was made before it could say so: once it is restored, everything is in a backup, which is this one.
  'last-backup.at': exportedAt,
  'last-backup.changedSince': null,
});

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
