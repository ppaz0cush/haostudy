import { nowIso, type Id, type IsoDateTime } from '@/domain';

/** What a page is, as the notes of a job keep it. Not whether it is public: no job changes that, and a page that was deleted comes back private. */
export interface PageState {
  link: string;
  title: string;
  sha256: string;
  /** Until January 2027, a page could be put into an archive. Nothing shows or sets that any more, and it stays as it is, because the version from before can read it. */
  archivedAt: IsoDateTime | null;
  createdAt: IsoDateTime;
}

/** The same as JSON, for a statement in which `p` is the row of a page. */
export const PAGE_STATE = `json_object('link', p.link, 'title', p.title, 'sha256', p.sha256, 'archivedAt', p.archived_at, 'createdAt', p.created_at)`;

/** Makes a page what `state` says, whether it exists or not; null deletes it. Does nothing when its HTML is not stored. */
export function writePage(db: D1Database, id: Id, state: PageState | null): D1PreparedStatement {
  if (!state) return db.prepare('DELETE FROM render_pages WHERE id = ?1').bind(id);
  const { link, title, sha256, archivedAt, createdAt } = state;
  return db
    .prepare(
      `INSERT INTO render_pages (id, link, title, sha256, archived_at, created_at, updated_at)
       SELECT ?1, ?2, ?3, sha256, ?5, ?6, ?7 FROM files WHERE sha256 = ?4
       ON CONFLICT (id) DO UPDATE SET link = excluded.link, title = excluded.title, sha256 = excluded.sha256,
         archived_at = excluded.archived_at, updated_at = excluded.updated_at`,
    )
    .bind(id, link, title, sha256, archivedAt, createdAt, nowIso());
}

/** Fails when one of these pages is not any more as it was read. Each is its id and its state as the database has said it, or null. */
export const guardPages = (
  db: D1Database,
  read: readonly (readonly [id: Id, state: string | null])[],
): D1PreparedStatement =>
  db
    .prepare(
      `UPDATE workspaces SET revision = iif(NOT EXISTS (
         SELECT 1 FROM json_each(?1) r WHERE (SELECT ${PAGE_STATE} FROM render_pages p WHERE p.id = r.value->>0) IS NOT r.value->>1
       ), revision, NULL) WHERE status = 'current'`,
    )
    .bind(JSON.stringify(read));

/** Until the end of the step, in which each of these pages is written again, they have links that nobody else can have. */
export const freeLinks = (db: D1Database, ids: readonly Id[]): D1PreparedStatement =>
  db
    .prepare(
      'UPDATE render_pages SET link = id WHERE id IN (SELECT value FROM json_each(?1)) AND link <> id',
    )
    .bind(JSON.stringify(ids));
