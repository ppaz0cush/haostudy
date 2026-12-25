import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { createClient, signedInClient, type Client } from '../testing/client';
import { resetDatabase } from '../testing/database';
import { clientOf } from './attempts';

beforeEach(async () => {
  await resetDatabase();
  await signedInClient();
});

const codeOf = async (answer: ReturnType<Client['signIn']>) => (await answer).error?.code;
const stored = async () =>
  (await env.DB.prepare('SELECT * FROM failed_sign_ins').all<{ attempts: number }>()).results;
/** One minute more, because the clock may jump back by seconds in between. See docs/testing.md. */
const pass = (minutes: number) =>
  env.DB.prepare("UPDATE failed_sign_ins SET until = strftime('%Y-%m-%dT%H:%M:%fZ', until, ?1)")
    .bind(`-${minutes + 1} minutes`)
    .run();

/** Wrong passwords from so many places that nobody else gets a chance. */
async function attackFromEverywhere(): Promise<void> {
  for (let place = 0; place < 10; place++) {
    const attacker = createClient({ address: `203.0.113.${place}` });
    await Promise.all(Array.from({ length: 10 }, (_, attempt) => attacker.signIn(`${attempt}`)));
  }
}

describe('signing in is refused', () => {
  it('after ten wrong passwords, also with the right one, but only from there', async () => {
    const attacker = createClient({ address: '203.0.113.7' });
    for (let attempt = 0; attempt < 10; attempt++) {
      expect(await codeOf(attacker.signIn(`guess ${attempt}`))).toBe('wrong_password');
    }
    const response = await attacker.send('POST', '/account/sign-in', { proof: 'a'.repeat(43) });
    expect(response.status).toBe(429);
    expect(Number(response.headers.get('Retry-After'))).toBeGreaterThan(840);
    expect(Number(response.headers.get('Retry-After'))).toBeLessThan(960);
    expect(await response.text()).toMatch(/too many wrong passwords. Try again in 1[56] minutes/);

    const owner = createClient({ address: '198.51.100.1' });
    expect(await owner.signIn('first')).toMatchObject({ done: true });
    expect(await codeOf(attacker.signIn('first'))).toBe('too_many_attempts');
    await pass(15);
    expect(await attacker.signIn('first')).toMatchObject({ done: true });
  });

  it('also when all of them arrive at the same moment', async () => {
    const attacker = createClient({ address: '203.0.113.7' });
    const answers = await Promise.all(
      Array.from({ length: 40 }, (_, attempt) => codeOf(attacker.signIn(`guess ${attempt}`))),
    );
    expect(answers.filter((code) => code === 'wrong_password')).toHaveLength(10);
    expect(answers.filter((code) => code === 'too_many_attempts')).toHaveLength(30);
    // However often somebody tries: refusing writes nothing, and never has to read more than this.
    expect(await stored()).toHaveLength(2);
  });

  it('for everybody when the wrong passwords come from many places', async () => {
    await attackFromEverywhere();
    expect(await codeOf(createClient().signIn('first'))).toBe('too_many_attempts');
    await pass(60);
    expect(await createClient().signIn('first')).toMatchObject({ done: true });
  });
});

it('a browser in which the user has signed in before is not kept out by what others do', async () => {
  const known = createClient();
  await known.signIn('first');
  await known.ask('POST', '/account/sign-out');
  await attackFromEverywhere();
  expect(await known.signIn('first')).toMatchObject({ done: true });

  // Nobody else is taken for it, and it cannot be used for guessing.
  const stranger = createClient();
  const { cookies } = known.memory();
  stranger.takeOver({ cookies: new Map([...cookies].map(([name]) => [name, 'a'.repeat(43)])) });
  expect(await codeOf(stranger.signIn('first'))).toBe('too_many_attempts');
  for (let attempt = 0; attempt < 10; attempt++) {
    expect(await codeOf(known.signIn(`guess ${attempt}`))).toBe('wrong_password');
  }
  expect(await codeOf(known.signIn('first'))).toBe('too_many_attempts');
});

it('the right password is not counted, however often somebody signs in', async () => {
  for (let time = 0; time < 12; time++) {
    expect(await createClient().signIn('first')).toMatchObject({ done: true });
  }
  expect((await stored()).map(({ attempts }) => attempts)).toEqual([0]);
});

it('a whole IPv6 connection counts as one place', () => {
  const from = (address: string) => clientOf(new Headers({ 'CF-Connecting-IP': address }));
  expect(from('2001:db8:1:2:aaaa::1')).toBe(from('2001:db8:1:2:bbbb:1:2:3'));
  expect(from('2001:db8:1:2::1')).not.toBe(from('2001:db8:1:3::1'));
  expect(from('203.0.113.7')).toBe('203.0.113.7');
});
