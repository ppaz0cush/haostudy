import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { API_PATH } from '@/contract';
import { createApp } from './app';
import { startProgram } from './testing/program';

/** What somebody gets there who only knows the address: the page of the app, or an answer of the server. */
async function open(path: string) {
  const page = { fetch: async () => new Response('<html>') };
  const answer = await createApp().fetch(new Request(`http://localhost${path}`), {
    ...env,
    ASSETS: page as unknown as Fetcher,
  });
  return { status: answer.status, isPage: (await answer.text()) === '<html>' };
}

describe('the main workspace has its pages below /main', () => {
  it.each([
    '/main',
    '/main/concepts/cpt_1',
    '/main/made-up',
    '/draft/boards',
    '/wiki/concepts',
    '/mainland',
  ])('%s is the app', async (path) => {
    expect(await open(path)).toEqual({ status: 200, isPage: true });
  });

  it.each(['/', '/questions/qst_1?x=y', '/settings/ai', '/connect'])(
    'and %s still is, where it always was',
    async (path) => {
      expect(await open(path)).toEqual({ status: 200, isPage: true });
    },
  );

  it('but its API is only where programs have always found it', async () => {
    const program = await startProgram();
    const id = await program.create('/concepts', { title: 'Redis' });
    expect(await program.ask('GET', `/concepts/${id}`)).toMatchObject({ title: 'Redis' });
    // A program that has made up this address must not take the page of the app for an answer.
    for (const path of [`/main${API_PATH}/concepts/${id}`, `/main${API_PATH}/health`]) {
      expect(await open(path), path).toEqual({ status: 404, isPage: false });
    }
    expect(await open(`${API_PATH}/health`)).toEqual({ status: 200, isPage: false });
    for (const base of ['/draft', '/wiki']) {
      expect(await open(`${base}${API_PATH}/health`)).toEqual({ status: 200, isPage: false });
    }
  });
});
