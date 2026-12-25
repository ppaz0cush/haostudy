import { env } from 'cloudflare:workers';
import type { Position } from '@/contract';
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

/** An empty current workspace. */
export async function startWorkspace(): Promise<{ id: string; known: Position }> {
  await resetDatabase();
  await activateWorkspace(env.DB, await createWorkspace(env.DB, null));
  const { id, revision, head } = (await describeCurrentWorkspace(env.DB))!;
  return { id, known: { revision, head } };
}
