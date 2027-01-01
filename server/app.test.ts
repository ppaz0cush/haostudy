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

describe('every address of a page is the app', () => {
  it.each([
    '/',
    '/tech',
    '/tech/concepts/cpt_1',
    '/tech/made-up',
    '/life/folders/fol_1',
    '/concepts/cpt_1?x=y',
    '/settings/ai',
    '/connect',
  ])('%s', async (path) => {
    expect(await open(path)).toEqual({ status: 200, isPage: true });
  });

  it('but the API of Tech is only at the root', async () => {
    const program = await startProgram();
    const id = await program.create('/concepts', { title: 'Redis' });
    expect(await program.ask('GET', `/concepts/${id}`)).toMatchObject({ title: 'Redis' });
    // A program that has made up this address must not take the page of the app for an answer.
    for (const path of [`/tech${API_PATH}/concepts/${id}`, `/tech${API_PATH}/health`]) {
      expect(await open(path), path).toEqual({ status: 404, isPage: false });
    }
    expect(await open(`${API_PATH}/health`)).toEqual({ status: 200, isPage: false });
    expect(await open(`/life${API_PATH}/health`)).toEqual({ status: 200, isPage: false });
  });
});
