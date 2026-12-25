import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import { deriveProof } from '@/contract';
import { createPasswordSql } from '../../tools/release/password-sql';
import { createClient, signedInClient } from '../testing/client';
import { resetDatabase } from '../testing/database';

beforeEach(resetDatabase);

/** As Cloudflare's console does it. */
async function run(sql: string): Promise<void> {
  await env.DB.batch(sql.split('\n').map((command) => env.DB.prepare(command)));
}

async function signIn(password: string) {
  const client = createClient();
  const { password: parameters } = await client.status();
  await client.ask('POST', '/account/sign-in', {
    proof: await deriveProof(password, parameters!),
  });
  return client.status();
}

it('sets the first password of a published server', async () => {
  await run(await createPasswordSql('a password with ümlauts'));
  expect(await signIn('a password with ümlauts')).toMatchObject({
    isSignedIn: true,
    canSetUp: false,
  });
});

it('replaces a forgotten password, signs out every browser, and allows new attempts at once', async () => {
  const earlier = await signedInClient();
  for (let attempt = 0; attempt < 11; attempt++) await createClient().signIn('was it this one?');
  await run(await createPasswordSql('the new password'));
  expect(await earlier.status()).toMatchObject({ isSignedIn: false });
  expect(await signIn('something else')).toMatchObject({ isSignedIn: false });
  expect(await signIn('the new password')).toMatchObject({ isSignedIn: true });
});
