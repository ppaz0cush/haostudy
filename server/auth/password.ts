import { toBase64Url, type PasswordParameters } from '@/contract';
import { nowIso } from '@/domain';
import { ApiError } from '../http/errors';

interface Credentials extends PasswordParameters {
  verifier: string;
}

export const readCredentials = (db: D1Database): Promise<Credentials | null> =>
  db.prepare('SELECT salt, iterations, verifier FROM credentials').first<Credentials>();

/**
 * The proof is a random-looking key with 256 bits, so one round of a fast hash is enough here: nobody can guess
 * it, only the password behind it, and each guess costs the rounds that the browser has done.
 */
export async function hashSecret(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return toBase64Url(new Uint8Array(digest));
}

/** Takes the same time wherever the first difference is. */
export function isEqual(a: string, b: string): boolean {
  let difference = a.length ^ b.length;
  for (let index = 0; index < a.length; index++) {
    difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return difference === 0;
}

export const isProofOf = async (proof: string, { verifier }: Credentials): Promise<boolean> =>
  isEqual(await hashSecret(proof), verifier);

/** The first password. Fails when there is one already. */
export async function setFirstPassword(
  db: D1Database,
  { salt, iterations, proof }: PasswordParameters & { proof: string },
): Promise<void> {
  const { meta } = await db
    .prepare(
      'INSERT OR IGNORE INTO credentials (id, salt, iterations, verifier, changed_at) VALUES (1, ?1, ?2, ?3, ?4)',
    )
    .bind(salt, iterations, await hashSecret(proof), nowIso())
    .run();
  if (meta.changes === 0) throw new ApiError('forbidden', 'There is a password already');
}

export const replacePassword = async (
  db: D1Database,
  { salt, iterations, proof }: PasswordParameters & { proof: string },
): Promise<D1PreparedStatement> =>
  db
    .prepare(
      'UPDATE credentials SET salt = ?1, iterations = ?2, verifier = ?3, changed_at = ?4 WHERE id = 1',
    )
    .bind(salt, iterations, await hashSecret(proof), nowIso());
