import { env } from 'cloudflare:workers';
import type { Position } from '@/contract';
import { inDraft } from '../workspaces/draft';
import {
  activateWorkspace,
  createWorkspace,
  describeCurrentWorkspace,
} from '../workspaces/workspaces';

/** The database is empty for every file, but not for every test in it. */
export async function resetDatabase(): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT name FROM sqlite_schema WHERE type = 'table' AND name <> 'd1_migrations'
     AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\'`,
  ).all<{ name: string }>();
  await env.DB.batch([
    env.DB.prepare('PRAGMA defer_foreign_keys = on'),
    ...results.map(({ name }) => env.DB.prepare(`DELETE FROM ${name}`)),
  ]);
}

interface Started {
  id: string;
  known: Position;
}

/** An empty current workspace. */
export async function startWorkspace(): Promise<Started> {
  await resetDatabase();
  return begin(env.DB);
}

/** An empty Draft beside it. */
export const startDraft = (): Promise<Started> => begin(inDraft(env).DB);

async function begin(db: D1Database): Promise<Started> {
  await activateWorkspace(db, await createWorkspace(db, null));
  const { id, revision, head } = (await describeCurrentWorkspace(db))!;
  return { id, known: { revision, head } };
}
