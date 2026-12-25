import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterAll, onTestFinished } from 'vitest';
import type { WorkspaceSnapshot } from '@/contract';
import type { Connection } from '@/data/server/connection';
import { createServerGateway } from '@/data/server/gateway';
import { databaseIn, dataFolderAt, type DataFolder } from '../../tools/data/folder.ts';
import { applyMigrations } from '../../tools/data/migrations.ts';
import { openRuntime, type Runtime } from '../../tools/data/runtime.ts';
import { withServer } from '../../tools/data/server.ts';
import { awkwardContent } from './awkward-content.ts';

/** An empty data folder that disappears after the test. */
export function temporaryFolder(): DataFolder {
  const path = mkdtempSync(join(tmpdir(), 'haostudy-tools-'));
  onTestFinished(() => rmSync(path, { recursive: true, force: true }));
  return dataFolderAt(path);
}

export async function withRuntime<T>(
  { state }: DataFolder,
  work: (runtime: Runtime) => Promise<T>,
): Promise<T> {
  const runtime = await openRuntime(state);
  try {
    return await work(runtime);
  } finally {
    await runtime.close();
  }
}

let prepared: Promise<DataFolder> | null = null;

/** Made once for each file with tests, because Wrangler takes seconds. */
async function prepare(): Promise<DataFolder> {
  const folder = dataFolderAt(mkdtempSync(join(tmpdir(), 'haostudy-tools-')));
  await applyMigrations(folder.state);
  return folder;
}

afterAll(async () => {
  if (prepared) rmSync((await prepared).path, { recursive: true, force: true });
});

/** A data folder with an empty database of the present version. */
export async function temporaryData(): Promise<DataFolder> {
  const folder = temporaryFolder();
  cpSync((await (prepared ??= prepare())).path, folder.path, { recursive: true });
  return folder;
}

/** The least that counts as data of the user. */
export const addWorkspace = (folder: DataFolder): Promise<unknown> =>
  withRuntime(folder, ({ db }) =>
    db
      .prepare(
        "INSERT INTO workspaces (id, status, revision, head, log_revision, log_head, created_at) VALUES ('w', 'current', 0, 'h', 0, 'h', '2026-12-25T10:00:00.000Z')",
      )
      .run(),
  );

/** Stores content in the same way as the app. What was there before is put aside. */
export const importInto = (folder: DataFolder, snapshot: WorkspaceSnapshot): Promise<unknown> =>
  withRuntime(folder, (runtime) =>
    withServer(runtime, (connection) => createServerGateway(connection).replaceAll(snapshot)),
  );

/** Changes the database in a way that the app never would. */
export function changeByHand(folder: DataFolder, sql: string, ...values: SQLInputValue[]): void {
  const db = new DatabaseSync(databaseIn(folder.state), { enableForeignKeyConstraints: false });
  try {
    db.prepare(sql).run(...values);
  } finally {
    db.close();
  }
}

let filled: Promise<DataFolder> | null = null;

async function fill(): Promise<DataFolder> {
  const folder = dataFolderAt(mkdtempSync(join(tmpdir(), 'haostudy-tools-')));
  await applyMigrations(folder.state);
  const earlier = awkwardContent();
  await importInto(folder, { ...earlier, documents: earlier.documents.toReversed() });
  await importInto(folder, awkwardContent());
  await withRuntime(folder, (runtime) => withServer(runtime, addHistory));
  return folder;
}

/** An earlier version of a document that shows a file which nothing else uses any more, and a setting. */
async function addHistory(connection: Connection): Promise<void> {
  const gateway = createServerGateway(connection);
  const { id: workspaceId, position } = (await gateway.loadWorkspace())!;
  const [document] = await gateway.getAll('documents');
  await gateway.save({
    id: 'batch-0001',
    workspaceId,
    since: position,
    changes: [
      { table: 'documents', id: document!.id, value: { ...document!, blocks: [], plainText: '' } },
    ],
    lost: [],
  });
}

afterAll(async () => {
  if (filled) rmSync((await filled).path, { recursive: true, force: true });
});

/** Awkward content, the same once more in the data that was put aside, and some history. */
export async function filledData(): Promise<DataFolder> {
  const folder = temporaryFolder();
  cpSync((await (filled ??= fill())).path, folder.path, { recursive: true });
  return folder;
}
