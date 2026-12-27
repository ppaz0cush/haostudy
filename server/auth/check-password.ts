import type { Context } from 'hono';
import { ApiError } from '../http/errors';
import type { AppEnv } from '../http/router';
import { countAttempt, forgetAttempts } from './attempts';
import { identifyClient } from './known-browsers';
import { isProofOf, readCredentials } from './password';

/** Fails when the proof is wrong, and after too many of those also when it is right. */
export async function checkPassword(c: Context<AppEnv>, proof: string): Promise<void> {
  const { DB: db } = c.env;
  const credentials = await readCredentials(db);
  if (!credentials) throw new ApiError('setup_required', 'There is no password yet');
  const client = await identifyClient(c);
  await countAttempt(db, client);
  if (!(await isProofOf(proof, credentials))) {
    throw new ApiError('wrong_password', 'The password is not correct');
  }
  await forgetAttempts(db, client);
}
