import { z } from 'zod';
import {
  COLLECTION_NAMES,
  nowIso,
  type Attachment,
  type CollectionName,
  type IsoDateTime,
  type Space,
} from '@/domain';
import {
  COLLECTION_SCHEMAS,
  currentSchemaVersion,
  documentSchema,
  FIRST_SCHEMA_VERSION,
  drawingSchema,
  migrateSnapshot,
  settingsSchema,
  type Settings,
  type WorkspaceCollections,
  type WorkspaceSnapshot,
} from '@/contract';
import { SPACE } from '@/shared/config/space';
import type { CompleteSnapshot } from './gateway/types';
import { ABOUT_BACKUPS, aboutBackupOf } from './last-backup';
import { getGateway } from './persistence';
import { currentSettings } from './settings';
import { currentSnapshot } from './snapshot';
import { createZip, isZip, openZip, type ZipEntry } from './zip';

/** Who has made it. Each workspace has a name of its own, so that nobody replaces one with the backup of the other. */
export const BACKUP_APPS = {
  tech: 'haostudy-tech',
  life: 'haostudy-life',
} as const satisfies Record<Space, string>;
/** What was called so before there were Tech and Life. */
const BEFORE = ['haostudy', 'haostudy-draft', 'haostudy-wiki'] as const;
const DATA_PATH = 'data.json';

const records = z.array(z.looseObject({ id: z.string() }));
/** An archive with the records in one file and every image as a file of its own. */
const archive = z.object({
  app: z.enum([...Object.values(BACKUP_APPS), ...BEFORE]),
  schemaVersion: z.number(),
  exportedAt: z.string(),
  collections: z.record(z.string(), records),
  documents: records,
  drawings: records.default([]),
  attachments: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      mimeType: z.string(),
      size: z.number(),
      createdAt: z.string(),
      path: z.string(),
    }),
  ),
  /** Ones that are damaged must not keep the knowledge from being restored. */
  settings: z.record(z.string(), z.unknown()).catch({}),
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
  const settings = await currentSettings().catch(() => {
    // Knowledge matters more than the theme.
    problems.push('Settings such as the theme could not be read');
    return {};
  });
  return { ...(await createChecked({ ...snapshot, settings }, problems)), at };
}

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

/** Where a file is in a backup. */
export const pathInBackup = ({ id, name }: Pick<Attachment, 'id' | 'name'>): string =>
  `files/${id}${/\.\w{1,8}$/.exec(name)?.[0] ?? ''}`;

/** Everything that a backup of a workspace consists of, for data of any version. */
export function entriesOfBackup(
  { collections, documents, drawings, attachments, settings }: Content,
  schemaVersion: number,
  space: Space = SPACE,
): ZipEntry[] {
  const data = {
    app: BACKUP_APPS[space],
    schemaVersion,
    exportedAt: nowIso(),
    collections,
    documents,
    drawings,
    attachments: attachments.map((attachment) => {
      const { blob: _, ...file } = attachment;
      return { ...file, path: pathInBackup(file) };
    }),
    settings,
  };
  return [
    { path: DATA_PATH, content: new Blob([JSON.stringify(data)]), compress: true },
    ...attachments.map((file) => ({ path: pathInBackup(file), content: file.blob })),
  ];
}

export async function writeBackup(
  content: Content,
  schemaVersion: number,
  extraFiles: readonly ZipEntry[] = [],
): Promise<Pick<Backup, 'file' | 'missingFiles'>> {
  const { file, skipped } = await createZip([
    ...entriesOfBackup(content, schemaVersion),
    ...extraFiles,
  ]);
  if (skipped.includes(DATA_PATH)) throw new Error('There is not enough memory for the backup');
  const missingFiles = content.attachments
    .filter((attachment) => skipped.includes(pathInBackup(attachment)))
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

/** Reads and checks a backup of this workspace, of this or any earlier version. Throws a readable error. */
export async function readBackup(backup: Blob): Promise<RestoredBackup> {
  if (!(await isZip(backup))) return restoredFrom(await readData(backup), SPACE);
  const files = await openZip(backup).catch(() => {
    throw new Error('This backup is damaged or was not downloaded completely.');
  });
  return readArchive(files);
}

type Files = ReadonlyMap<string, () => Promise<Blob>>;

/** The same for an archive that is open. One that the tools have made has both workspaces, each in a folder with its name. */
export const readArchive = async (files: Files, space: Space = SPACE): Promise<RestoredBackup> =>
  restoredFrom(await readFiles(files, space), space);

interface Opened {
  data: z.output<typeof archive>;
  attachments: Attachment[];
  missingFiles: string[];
}

function restoredFrom({ data, attachments, missingFiles }: Opened, space: Space): RestoredBackup {
  if (data.schemaVersion > currentSchemaVersion()) {
    throw new Error('This backup was made by a newer version of HaoStudy.');
  }
  if (data.app !== BACKUP_APPS[space]) {
    throw new Error(
      data.app === BACKUP_APPS.tech || data.app === BACKUP_APPS.life
        ? `This backup is from ${data.app === BACKUP_APPS.tech ? 'Tech' : 'Life'}. Go there to restore it.`
        : 'This backup is from before Tech and Life, and cannot be opened any more.',
    );
  }
  if (data.schemaVersion < FIRST_SCHEMA_VERSION) throw notABackup();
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
    settings: settingsIn(data, space),
    source: `backup:${data.exportedAt}`,
  };
}

const settingsIn = (
  { settings, exportedAt }: Pick<Opened['data'], 'settings' | 'exportedAt'>,
  space: Space,
): Settings => ({
  ...Object.fromEntries(
    Object.entries(settings).filter(
      // When the other workspace was backed up is no part of this one.
      ([name, value]) =>
        !name.startsWith(ABOUT_BACKUPS) && settingsSchema.safeParse({ [name]: value }).success,
    ),
  ),
  // The file was made before it could say so: once it is restored, everything is in a backup, which is this one.
  [`${aboutBackupOf(space)}at`]: exportedAt,
  [`${aboutBackupOf(space)}changedSince`]: null,
});

async function readFiles(files: Files, space: Space): Promise<Opened> {
  const paths = [...files.keys()].filter((path) => `/${path}`.endsWith(`/${DATA_PATH}`));
  // Most programs that pack an unpacked backup again put its folder into the archive.
  const dataPath = paths.find((path) => `/${path}`.endsWith(`/${space}/${DATA_PATH}`)) ?? paths[0];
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

/** The records without their files: somebody has taken them out of an archive. */
async function readData(backup: Blob): Promise<Opened> {
  const data = parse(archive, await backup.text());
  return { data, attachments: [], missingFiles: data.attachments.map(({ name }) => name) };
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
