import { createServer, type Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nothingHere } from '../../server/public/notice.ts';
import { checkRender, checkServer } from '../../tools/release/smoke-test.ts';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';
const PAGE = '<div id="root"></div><script type="module" src="/assets/index-1a2b.js"></script>';
const PROTECTED = {
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'public, max-age=0, must-revalidate',
};

/** Stands for the address of the server in its answers. */
const HERE = 'https://here';
const RESOURCE = '/.well-known/oauth-protected-resource/mcp';

type Answer = [status: number, body: string, headers?: Record<string, string>];

const healthy: Record<string, Answer> = {
  '/api/v1/health': [200, JSON.stringify({ commit: '0123456', environment: 'production' })],
  '/api/v1/account': [200, JSON.stringify({ canSetUp: false, password: {} })],
  '/api/v1/account/': [401, '{}'],
  '/api/v1/': [401, '{}'],
  '/assets/index-1a2b.js': [
    200,
    '',
    { 'Content-Type': 'text/javascript', 'Cache-Control': 'public, max-age=31536000, immutable' },
  ],
  '/assets/': [404, ''],
  '/.well-known/': [404, '{}'],
  [RESOURCE]: [200, JSON.stringify({ resource: `${HERE}/mcp` })],
  '/.well-known/oauth-authorization-server': [200, JSON.stringify({ issuer: HERE })],
  '/mcp': [401, '{}', { 'WWW-Authenticate': `Bearer resource_metadata="${HERE}${RESOURCE}"` }],
  '/connect': [200, PAGE, { ...PROTECTED, 'Cross-Origin-Opener-Policy': 'unsafe-none' }],
  '/': [200, PAGE, PROTECTED],
};

let server: Server | undefined;
afterEach(() => server?.close());

/** Answers with the longest path that fits, except for what is different in the test. */
async function start(different: Record<string, Answer | (() => Answer)> = {}): Promise<URL> {
  const answers = Object.entries({ ...healthy, ...different }).toSorted(
    ([one], [other]) => other.length - one.length,
  );
  server = createServer((request, response) => {
    const [, answer] = answers.find(([path]) => request.url!.startsWith(path))!;
    const [status, body, headers = {}] = typeof answer === 'function' ? answer() : answer;
    const say = (text: string) => text.replace(HERE, `http://${request.headers.host}`);
    for (const [name, value] of Object.entries(headers)) response.setHeader(name, say(value));
    response.writeHead(status).end(say(body));
  });
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done));
  return new URL(`http://127.0.0.1:${(server.address() as { port: number }).port}`);
}

const check = async (different?: Record<string, Answer>) =>
  checkServer(await start(different), { commit: COMMIT, pause: 0 });

it('is satisfied with a healthy server', async () => {
  expect(await check()).toEqual(['Version: 0123456']);
});

it('waits until Cloudflare does not answer with the earlier version any more', async () => {
  const inTurns = ['fedcba9', '0123456', 'fedcba9', '0123456', '0123456', 'fedcba9'];
  let asked = 0;
  const health = (): Answer => {
    const commit = inTurns[asked++] ?? '0123456';
    return [200, JSON.stringify({ commit, environment: 'production' })];
  };
  await checkServer(await start({ '/api/v1/health': health }), { commit: COMMIT, pause: 0 });
  expect(asked).toBe(inTurns.length + 10);
});

it('waits for the files of a new version, which can come later than its server', async () => {
  let asked = 0;
  const script = (): Answer => (++asked < 4 ? [404, ''] : healthy['/assets/index-1a2b.js']!);
  await checkServer(await start({ '/assets/index-1a2b.js': script }), { commit: COMMIT, pause: 0 });
  expect(asked).toBe(4);
});

it('mentions that there is no password yet', async () => {
  const account = JSON.stringify({ canSetUp: false, password: null });
  expect(await check({ '/api/v1/account': [200, account] })).toHaveLength(2);
});

it.each<[string, Record<string, Answer>, string]>([
  [
    'an earlier version still runs',
    { '/api/v1/health': [200, JSON.stringify({ commit: 'fedcba9' })] },
    'does not run the expected version',
  ],
  [
    'it is a build for a local computer',
    {
      '/api/v1/health': [200, JSON.stringify({ commit: '0123456', environment: 'local' })],
      '/api/v1/account': [200, JSON.stringify({ canSetUp: true, password: null })],
    },
    'Whoever comes first can choose the password',
  ],
  ['data is open to everybody', { '/api/v1/': [200, '{}'] }, '/api/v1/workspace answers 200'],
  ['Render is not there', { '/render': [404, ''] }, '/render is not the page of the app'],
  ['the protection is missing', { '/': [200, PAGE] }, 'Content-Security-Policy is missing'],
  [
    'the page may be kept without asking',
    { '/': [200, PAGE, { ...PROTECTED, 'Cache-Control': 'max-age=3600' }] },
    'may be kept without asking',
  ],
  [
    'the page has a script that never comes',
    { '/assets/': [404, ''], '/assets/index-1a2b.js': [404, ''] },
    'The script of the page is missing',
  ],
  ['a missing file is answered with the page', { '/assets/': [200, PAGE] }, 'answered with 200'],
  [
    'AIs are sent to another address',
    { [RESOURCE]: [200, '{"resource":"https://other.example/mcp"}'] },
    'oauth-protected-resource/mcp names another address',
  ],
  [
    'AIs get the page instead of what they look for',
    { '/.well-known/': [200, PAGE], '/.well-known/oauth-authorization-server': [200, PAGE] },
    'oauth-authorization-server is not there\n  - /.well-known/none is answered with 200',
  ],
  ['AIs are not asked to sign in', { '/mcp': [401, '{}'] }, 'does not say how to sign in'],
  ['everybody can use the address for AIs', { '/mcp': [200, '{}'] }, '/mcp answers 200'],
  ['an AI loses its window', { '/connect': [200, PAGE, PROTECTED] }, 'cannot answer the window'],
])('fails when %s', async (_name, different, problem) => {
  await expect(check(different)).rejects.toThrow(problem);
});

it('says that there is no such address, instead of calling the version wrong', async () => {
  // Without the internet, the computer could not know that.
  const cause = Object.assign(new Error('getaddrinfo'), { code: 'ENOTFOUND' });
  const request = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new TypeError('failed', { cause }));
  const typo = new URL('https://haostudy.invalid');
  const looking = checkServer(typo, { commit: COMMIT, pause: 0 });
  await expect(looking).rejects.toThrow('The address of the app (HAOSTUDY_URL) does not exist');
  request.mockRestore();
});

describe('the public address of Render', () => {
  const SAVING = { '/.memory': [404, '{}', { 'Access-Control-Allow-Origin': '*' }] } satisfies Record<string, Answer>; // prettier-ignore

  it('is waited for, because it is new once', async () => {
    const nothing: Answer = [404, await nothingHere().text()];
    let asked = 0;
    const answer = (): Answer => (++asked < 3 ? [404, 'There is nothing here yet'] : nothing);
    await checkRender(await start({ '/': answer, '/api/v1/health': nothing, ...SAVING }), 0);
    expect(asked).toBe(3);
  });

  it('is wrong when the app can be reached there, or HaoStudy does not answer', async () => {
    const nothing: Answer = [404, await nothingHere().text()];
    const withApp = checkRender(await start({ '/': nothing }), 0);
    await expect(withApp).rejects.toThrow('/api/v1/health is answered with 200');
    server!.close();
    const alone = checkRender(await start({ '/': [503, 'cannot be shown'] }), 0);
    await expect(alone).rejects.toThrow('/ is answered with 503');
  });

  it('is wrong when private pages cannot save there', async () => {
    const nothing: Answer = [404, await nothingHere().text()];
    const refused = checkRender(await start({ '/': nothing, '/api/v1/health': nothing }), 0);
    await expect(refused).rejects.toThrow('private pages cannot save');
  });

  it('is never named, because the logs are public', async () => {
    const cause = Object.assign(new Error('getaddrinfo ENOTFOUND render.x'), { code: 'ENOTFOUND' });
    const request = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new TypeError('failed', { cause }));
    const failure = await checkRender(new URL('https://render.x'), 0).catch(String);
    expect(failure).toBe('Error: Links to pages of Render do not work: ENOTFOUND');
    request.mockRestore();
  });
});
