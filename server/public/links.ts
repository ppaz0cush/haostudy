import type { ListedConcept } from '@/contract';
import { nowIso, SPACES, type Id } from '@/domain';
import { spaceOf, STATUS_IN, type WorkspaceRow } from '../workspaces/workspaces';
import type { KindName, Target } from './types';

/**
 * Null when there is nothing at this link for strangers, whatever the reason: the same is done and read for a link that has never existed and for a page that is private. What is in data that
 * were put aside is not public any more.
 */
export async function findPublic(db: D1Database, link: string): Promise<Target | null> {
  const found = await db
    .prepare(
      `SELECT l.kind, l.target_id AS id, l.workspace_id AS workspaceId, w.status
       FROM public_links l LEFT JOIN workspaces w ON w.id = l.workspace_id WHERE l.link = ?1`,
    )
    .bind(link)
    .first<{ kind: string; id: Id; workspaceId: string | null; status: string | null }>();
  if (!found) return null;
  const { kind, id, workspaceId, status } = found;
  if (workspaceId === null) return { link, kind, id, space: null };
  const space = SPACES.find((one) => STATUS_IN[one].replace('$1', 'current') === status);
  return space ? { link, kind, id, space } : null;
}

/** The concepts that everybody can read, from every workspace, the one that was shared last first. */
export async function listShared(db: D1Database): Promise<ListedConcept[]> {
  const { results } = await db
    .prepare(
      `SELECT c.id, c.title, w.status, l.since, c.updated_at AS updatedAt
       FROM public_links l JOIN workspaces w ON w.id = l.workspace_id JOIN concepts c ON c.workspace_id = w.id AND c.id = l.target_id
       WHERE l.kind = 'concept' AND w.status LIKE '%current%' ORDER BY l.since DESC, l.link`,
    )
    .all<Omit<ListedConcept, 'workspace'> & Pick<WorkspaceRow, 'status'>>();
  return results.map(({ status, ...concept }) => ({ ...concept, workspace: spaceOf({ status }) }));
}

/** Which of these links everybody can open. */
export async function findAllPublic(
  db: D1Database,
  links: readonly string[],
): Promise<ReadonlySet<string>> {
  if (links.length === 0) return new Set();
  const { results } = await db
    .prepare('SELECT link FROM public_links WHERE link IN (SELECT value FROM json_each(?1))')
    .bind(JSON.stringify(links))
    .all<{ link: string }>();
  return new Set(results.map(({ link }) => link));
}

/**
 * Does nothing when it is public already. Fails when a page of Render has the link. One statement, so that a concept that is deleted at the same moment is not public when it comes back:
 * `changes` is 0 when there is none, and when it is public already.
 */
export const shareConcept = (db: D1Database, id: Id) =>
  db
    .prepare(
      `INSERT INTO public_links (link, kind, target_id, workspace_id, since)
       SELECT c.id, 'concept', c.id, c.workspace_id, ?2 FROM workspaces w CROSS JOIN concepts c ON c.workspace_id = w.id AND c.id = ?1
       WHERE w.status = 'current'
         AND NOT EXISTS (SELECT 1 FROM public_links l WHERE l.link = c.id AND l.kind = 'concept' AND l.workspace_id = c.workspace_id)`,
    )
    .bind(id, nowIso());

/** The same for a page of Render, at the link that it has at that moment. With a checksum, only when it has this HTML: nothing is public of a change that was refused. */
export const makePagePublic = (db: D1Database, id: Id, sha256?: string) =>
  db
    .prepare(
      `INSERT INTO public_links (link, kind, target_id, since) SELECT p.link, 'render', p.id, ?2 FROM render_pages p
       WHERE p.id = ?1 AND p.sha256 = coalesce(?3, p.sha256) AND NOT EXISTS (SELECT 1 FROM public_links l WHERE l.link = p.link AND l.kind = 'render' AND l.target_id = p.id)`,
    )
    .bind(id, nowIso(), sha256 ?? null);

export const makePagePrivate = (db: D1Database, id: Id) =>
  db
    .prepare(
      `DELETE FROM public_links WHERE link = (SELECT link FROM render_pages WHERE id = ?1) AND kind = 'render'`,
    )
    .bind(id);

export const makePrivate = (db: D1Database, kind: KindName, link: string) =>
  db.prepare('DELETE FROM public_links WHERE link = ?1 AND kind = ?2').bind(link, kind);
