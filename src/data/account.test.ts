import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPasswordParameters } from '@/contract';
import { connection, signIn, useAccess } from './account';

const signedOut = () =>
  Response.json(
    { error: { code: 'signed_out', message: 'You are not signed in' } },
    { status: 401 },
  );

let answers: Record<string, () => Response | Promise<Response>>;

beforeEach(() => {
  useAccess.setState({ problem: null, isAsking: false });
  vi.stubGlobal('caches', { delete: async () => true });
  answers = {
    '/account': () => Response.json({ password: createPasswordParameters(), canSetUp: false }),
    '/account/sign-in': () => Response.json({ done: true }),
  };
  vi.stubGlobal('fetch', async (url: string) => {
    const answer = answers[url.replace(/^.*\/api\/v1/, '')];
    return answer ? answer() : signedOut();
  });
});
afterEach(() => vi.unstubAllGlobals());

it('asks for the password once when the session has ended, also while something else is on its way', async () => {
  const { promise, resolve: arrive } = Promise.withResolvers<Response>();
  answers['/slow'] = () => promise;
  const slow = connection.get('/slow');
  await expect(connection.get('/anything')).rejects.toThrow('signed out');
  expect(useAccess.getState()).toEqual({ problem: 'signed-out', isAsking: true });

  await signIn('correct horse battery');
  // It was sent before, and is refused only now.
  arrive(signedOut());
  await expect(slow).rejects.toThrow('signed out');
  expect(useAccess.getState()).toEqual({ problem: null, isAsking: false });

  // But when the session ends again, the user has to know.
  await expect(connection.get('/anything')).rejects.toThrow('signed out');
  expect(useAccess.getState()).toEqual({ problem: 'signed-out', isAsking: true });
});
