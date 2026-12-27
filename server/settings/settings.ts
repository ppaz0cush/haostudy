import type { Settings } from '@/contract';
import { nowIso } from '@/domain';
import { noteSettings } from '../activity/notes';
import type { Editor } from '../shared/edit';

/** Everything that was chosen. What nobody has changed yet is missing, and the app knows its default. */
export async function readSettings(db: D1Database): Promise<Settings> {
  const { results } = await db
    .prepare('SELECT name, value FROM settings ORDER BY name')
    .all<{ name: string; value: string }>();
  return Object.fromEntries(results.map(({ name, value }) => [name, JSON.parse(value) as unknown]));
}

/** Changes the given settings and leaves the others alone, so that two computers do not undo each other's. */
export async function changeSettings(
  { db, actor, job }: Editor,
  settings: Settings,
): Promise<void> {
  const now = nowIso();
  const statements = Object.entries(settings).map(([name, value]) =>
    db
      .prepare(
        `INSERT INTO settings (name, value, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT (name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .bind(name, JSON.stringify(value), now),
  );
  if (statements.length === 0) return;
  await db.batch([...(job ? noteSettings(db, actor, job, settings) : []), ...statements]);
}
