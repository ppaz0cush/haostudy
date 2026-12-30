import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterAll, onTestFinished } from 'vitest';
import type { WorkspaceSnapshot } from '@/contract';
import type { Connection } from '@/data/server/connection';
import { createServerGateway } from '@/data/server/gateway';
import { sha256Of } from '../../tools/checksum.ts';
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
  const old = new Blob(['Only earlier data has this file'], { type: 'text/plain' });
  await importInto(folder, {
    ...earlier,
    documents: earlier.documents.toReversed(),
    attachments: [
      ...earlier.attachments,
      {
        ...earlier.attachments[0]!,
        id: 'att_old',
        name: 'old.txt',
        mimeType: old.type,
        size: old.size,
        blob: old,
      },
    ],
  });
  await importInto(folder, awkwardContent());
  await withRuntime(folder, (runtime) => withServer(runtime, addHistory));
  await withRuntime(folder, (runtime) => withServer(runtime, addRenderPage));
  return folder;
}

async function addRenderPage(connection: Connection): Promise<void> {
  const html = new Blob(['<!doctype html><title>Đồng bộ 🎯</title>']);
  const sha256 = sha256Of(await html.bytes());
  await connection.putFile(`/files/${sha256}`, html);
  const page = { id: 'pag_000000000001', link: 'dong-bo', title: 'Đồng bộ 🎯', sha256 };
  await connection.send('POST', '/render/pages', page);
}

/** Earlier versions of documents. One is so long that the server does not compress it. */
async function addHistory(connection: Connection): Promise<void> {
  const gateway = createServerGateway(connection);
  const { id: workspaceId, position } = (await gateway.loadWorkspace())!;
  const documents = await gateway.getAll('documents');
  const emptied = {
    ...documents.find(({ id }) => id === 'doc_answer')!,
    blocks: [],
    plainText: '',
  };
  const short = documents.find(({ id }) => id === 'doc_nobody')!;
  const text = 'Long 🙂 '.repeat(30_000);
  const long = {
    ...short,
    blocks: [
      {
        id: 'b',
        type: 'paragraph',
        props: {},
        children: [],
        content: [{ type: 'text' as const, text, styles: {} }],
      },
    ],
  };
  let since = position;
  for (const [index, document] of [emptied, long, short].entries()) {
    const result = await gateway.save({
      id: `batch-000${index}`,
      workspaceId,
      since,
      changes: [{ table: 'documents', id: document.id, value: document }],
      lost: [],
    });
    if (result.type !== 'saved') throw new Error('Somebody else has saved');
    since = result.position;
  }
}

afterAll(async () => {
  if (filled) rmSync((await filled).path, { recursive: true, force: true });
});

/** Awkward content, the same once more in the data that was put aside, some history, and a page of Render. */
export async function filledData(): Promise<DataFolder> {
  const folder = temporaryFolder();
  cpSync((await (filled ??= fill())).path, folder.path, { recursive: true });
  return folder;
}
