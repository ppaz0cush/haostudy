import type { newRenderPageSchema, RenderPage, renderPageChangeSchema } from '@/contract';
import { nowIso } from '@/domain';
import type { z } from 'zod';
import { ApiError } from '../http/errors';
import { makePagePrivate, makePagePublic } from '../public/links';

interface Row extends Omit<RenderPage, 'isArchived' | 'isPublic'> {
  isArchived: number;
  isPublic: number;
}

const PAGES = `SELECT p.id, p.link, p.title, p.sha256, coalesce(f.size, 0) AS size, p.archived_at IS NOT NULL AS isArchived,
    l.link IS NOT NULL AS isPublic, p.created_at AS createdAt, p.updated_at AS updatedAt
  FROM render_pages p LEFT JOIN files f ON f.sha256 = p.sha256
    LEFT JOIN public_links l ON l.link = p.link AND l.kind = 'render' AND l.target_id = p.id`;

const toPage = ({ isArchived, isPublic, ...page }: Row): RenderPage => ({
  ...page,
  isArchived: isArchived === 1,
  isPublic: isPublic === 1,
});

export async function listPages(db: D1Database): Promise<RenderPage[]> {
  const { results } = await db.prepare(`${PAGES} ORDER BY p.created_at DESC, p.id`).all<Row>();
  return results.map(toPage);
}

/** Carries out a change, and returns the page as it is afterwards. */
async function save(
  db: D1Database,
  id: string,
  sha256: string | undefined,
  ...changes: D1PreparedStatement[]
): Promise<RenderPage> {
  const results = await db.batch<Row>([
    ...changes,
    db.prepare(`${PAGES} WHERE p.id = ?1`).bind(id),
  ]);
  const found = results.at(-1);
  const page = found?.results[0];
  // The change has done nothing then: it asks for the file itself, because one that is missing would be noticed by a stranger first.
  if (sha256 && page?.sha256 !== sha256) {
    const isStored = await db.prepare('SELECT 1 FROM files WHERE sha256 = ?1').bind(sha256).first();
    if (!isStored) {
      throw new ApiError('inconsistent', 'The HTML has to be stored first: PUT /files/{sha256}');
    }
  }
  if (!page) throw new ApiError('not_found', 'This page does not exist any more');
  return toPage(page);
}

/** Only the user can open it. When the same request comes twice, because its answer was lost, there is one page. */
export function addPage(
  db: D1Database,
  page: z.output<typeof newRenderPageSchema>,
): Promise<RenderPage> {
  const { id, link, title, sha256, isArchived } = page;
  const now = nowIso();
  return save(
    db,
    id,
    sha256,
    db
      .prepare(
        `INSERT INTO render_pages (id, link, title, sha256, archived_at, created_at, updated_at)
         SELECT ?1, ?2, ?3, sha256, ?5, ?6, ?7 FROM files WHERE sha256 = ?4 ON CONFLICT (id) DO NOTHING`,
      )
      .bind(id, link, title, sha256, isArchived ? now : null, page.createdAt ?? now, now),
  );
}

/** What is not named stays. Another link or other HTML counts at once, and nothing leads back to the one before. */
export function changePage(
  db: D1Database,
  id: string,
  { link, title, sha256, isArchived, isPublic }: z.output<typeof renderPageChangeSchema>,
): Promise<RenderPage> {
  return save(
    db,
    id,
    sha256,
    db
      .prepare(
        `UPDATE render_pages SET link = coalesce(?2, link), title = coalesce(?3, title), sha256 = coalesce(?4, sha256),
           archived_at = CASE ?5 WHEN 1 THEN coalesce(archived_at, ?6) WHEN 0 THEN NULL ELSE archived_at END, updated_at = ?6
         WHERE id = ?1 AND (?4 IS NULL OR EXISTS (SELECT 1 FROM files WHERE sha256 = ?4))`,
      )
      .bind(
        id,
        link ?? null,
        title ?? null,
        sha256 ?? null,
        isArchived === undefined ? null : Number(isArchived),
        nowIso(),
      ),
    ...(isPublic === undefined
      ? []
      : [isPublic ? makePagePublic(db, id, sha256) : makePagePrivate(db, id)]),
  );
}

/** For good. Its HTML stays in the storage like every file that nothing uses any more, and nobody can open it there. */
export async function removePage(db: D1Database, id: string): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM render_pages WHERE id = ?1').bind(id),
    db.prepare('DELETE FROM render_memory WHERE page_id = ?1').bind(id),
  ]);
}

/** The checksum of its HTML. */
export const findContent = (db: D1Database, id: string): Promise<string | null> =>
  db.prepare('SELECT sha256 FROM render_pages WHERE id = ?1').bind(id).first<string>('sha256');
