import { createPasswordParameters, deriveProof, toBase64Url } from '../../src/contract/password.ts';

/**
 * The commands that set the password in the database, as the server itself does when somebody changes it: browsers have
 * to sign in again, keys of programs stay valid. They contain the password only in the form in which the server keeps it.
 * Whoever has forgotten a password has probably tried so many that the server refuses all of them for a while.
 */
export async function createPasswordSql(password: string): Promise<string> {
  const { salt, iterations } = createPasswordParameters();
  const proof = new TextEncoder().encode(await deriveProof(password, { salt, iterations }));
  const verifier = toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', proof)));
  return [
    `INSERT INTO credentials (id, salt, iterations, verifier, changed_at) VALUES (1, '${salt}', ${iterations}, '${verifier}', '${new Date().toISOString()}') ON CONFLICT (id) DO UPDATE SET salt = excluded.salt, iterations = excluded.iterations, verifier = excluded.verifier, changed_at = excluded.changed_at;`,
    `DELETE FROM sessions WHERE kind = 'browser';`,
    'DELETE FROM failed_sign_ins;',
  ].join('\n');
}
