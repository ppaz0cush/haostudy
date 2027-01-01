import { toBase64Url } from '@/contract';
import { nowIso } from '@/domain';
import { hashSecret } from '../auth/password';

/**
 * How the user opens a page that is private. The public address must never know the session of HaoStudy, so it asks for something that opens this one page and nothing else:
 *
 * 1. The app, where he has signed in, gets a ticket. It stands in the address that the browser goes to, so it is valid for a minute and once.
 * 2. The public address takes the ticket, and gives the browser a pass in its place: a cookie that no script can read, and that is only sent to the address of this page.
 *
 * Both are the same row, and end with the session that has asked for them: signing out ends them as well.
 */
const TICKET = 60_000;
const DAY = 24 * 60 * 60_000;
/** Since he has used it last. As long as a browser stays signed in, so that a page in a tab that has been open for weeks still opens, and still saves what he has ticked. */
const PASS = 30 * DAY;

const random = (): string => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
const inFuture = (time: number): string => new Date(Date.now() + time).toISOString();

/**
 * What the script in a private page may know, so that it can save what the page remembers. It follows from the pass, and nobody can get from it to the pass, which opens the page.
 * Only the hash of this one is stored.
 */
const scriptTokenOf = (pass: string): Promise<string> => hashSecret(pass);
const storedFor = async (pass: string): Promise<string> => hashSecret(await scriptTokenOf(pass));

/** A ticket for the page at this link. Null when there is none. */
export async function createTicket(
  db: D1Database,
  link: string,
  sessionId: string,
): Promise<string | null> {
  const ticket = random();
  const [, made] = await db.batch([
    db
      .prepare(
        `DELETE FROM render_passes WHERE expires_at < ?1 OR NOT EXISTS (SELECT 1 FROM sessions s WHERE s.id = session_id)`,
      )
      .bind(nowIso()),
    db
      .prepare(
        `INSERT INTO render_passes (token_hash, page_id, session_id, kind, expires_at)
         SELECT ?1, id, ?3, 'ticket', ?4 FROM render_pages WHERE link = ?2`,
      )
      .bind(await hashSecret(ticket), link, sessionId, inFuture(TICKET)),
  ]);
  return made!.meta.changes > 0 ? ticket : null;
}

/** Takes the ticket for the page at this link, and returns the pass. Null when it is not valid, for whatever reason. */
export async function takeTicket(
  db: D1Database,
  link: string,
  ticket: string,
): Promise<string | null> {
  const pass = random();
  const { meta } = await db
    .prepare(
      `UPDATE render_passes SET token_hash = ?3, kind = 'pass', expires_at = ?4
       WHERE token_hash = ?1 AND kind = 'ticket' AND expires_at > ?5 AND page_id = (SELECT id FROM render_pages WHERE link = ?2)`,
    )
    .bind(await hashSecret(ticket), link, await storedFor(pass), inFuture(PASS), nowIso())
    .run();
  return meta.changes > 0 ? pass : null;
}

interface PrivatePage {
  id: string;
  sha256: string;
}

/** The page at this link, when the pass is for this one and still valid. */
export async function findWithPass(
  db: D1Database,
  link: string,
  pass: string,
): Promise<PrivatePage | null> {
  const hash = await storedFor(pass);
  const found = await db
    .prepare(
      `SELECT p.id, p.sha256, a.expires_at AS expiresAt FROM render_passes a
         CROSS JOIN sessions s ON s.id = a.session_id AND (s.expires_at IS NULL OR s.expires_at > ?3)
         CROSS JOIN render_pages p ON p.id = a.page_id AND p.link = ?2
       WHERE a.token_hash = ?1 AND a.kind = 'pass' AND a.expires_at > ?3`,
    )
    .bind(hash, link, nowIso())
    .first<PrivatePage & { expiresAt: string }>();
  if (!found) return null;
  const { expiresAt, ...page } = found;
  await prolong(db, hash, expiresAt);
  return page;
}

/** At most once a day, because it costs a write. */
async function prolong(db: D1Database, hash: string, expiresAt: string): Promise<void> {
  if (Date.parse(expiresAt) - Date.now() > PASS - DAY) return;
  await db
    .prepare('UPDATE render_passes SET expires_at = ?2 WHERE token_hash = ?1')
    .bind(hash, inFuture(PASS))
    .run();
}
