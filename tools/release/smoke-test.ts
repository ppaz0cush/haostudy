import { setTimeout as wait } from 'node:timers/promises';
import { NOTHING_HERE } from '../../server/public/notice.ts';
import { MEMORY_PATH } from '../../src/domain/remembered.ts';
import { renderAddress } from './configuration.ts';

/** Cloudflare refuses programs that do not say who they are. */
const HEADERS = { 'User-Agent': 'HaoStudy smoke test' };
/**
 * The new version reaches all of Cloudflare's computers within some seconds. Until then, old and new ones answer in turns:
 * for 16 seconds when it was measured.
 */
const ATTEMPTS = 60;
const PAUSE = 1_000;
const IN_A_ROW = 10;
/** The files of a version can arrive a moment after the server that names them. */
const FILE_ATTEMPTS = 20;
/** The address of Render is new once, and nobody knows how long Cloudflare needs for that. */
const RENDER_PAUSE = 5_000;

interface Health {
  commit: string;
  environment: string;
}

export interface Expectations {
  /** The complete name of a commit. Without it, any version is fine. */
  commit?: string;
  pause?: number;
}

/** Says nothing about the version that was published. */
export class AddressError extends Error {
  constructor() {
    super(
      'The address of the app (HAOSTUDY_URL) does not exist. Compare it with the one at Cloudflare, under Workers & Pages, haostudy. A new address can need some minutes, so open it in a browser before you correct anything.',
    );
  }
}

/**
 * Looks at a published server from outside, without signing in and without changing anything. Fails with everything that
 * is wrong. Never says the address, because the logs of a public repository are public.
 */
export async function checkServer(
  address: URL,
  { commit, pause = PAUSE }: Expectations = {},
): Promise<string[]> {
  const get = (path: string, init?: RequestInit) =>
    fetch(new URL(path, address), { headers: HEADERS, redirect: 'manual', ...init });

  const health = await waitForVersion(get, commit, pause);
  const problems: string[] = [];
  const notes = [`Version: ${health.commit}`];
  const expect = (isTrue: boolean, problem: string) => {
    if (!isTrue) problems.push(problem);
  };

  expect(health.environment === 'production', 'The server was built for a local computer');

  const account = (await (await get('/api/v1/account')).json()) as {
    canSetUp: boolean;
    password: object | null;
  };
  expect(!account.canSetUp, 'Whoever comes first can choose the password');
  if (!account.password)
    notes.push('There is no password yet: docs/deployment.md, "The first password"');

  for (const path of [
    'workspace',
    'workspaces/none/attachments/none/content',
    'account/access',
    'render/pages',
  ]) {
    const { status } = await get(`/api/v1/${path}`);
    expect(status === 401, `/api/v1/${path} answers ${status} to somebody who has not signed in`);
  }

  let page = '';
  for (const path of [
    '/render',
    '/',
    '/tech/concepts/none',
    '/life/concepts/none',
    // From before there were Tech and Life.
    '/main/concepts/none',
  ]) {
    const answer = await get(path);
    page = await answer.text();
    expect(answer.ok && page.includes('id="root"'), `${path} is not the page of the app`);
    for (const problem of findMissingProtection(answer.headers))
      problems.push(`${path}: ${problem}`);
    const caching = answer.headers.get('Cache-Control') ?? '';
    expect(/max-age=0|no-cache/.test(caching), `${path} may be kept without asking: ${caching}`);
  }

  const script = /src="(\/assets\/[^"]+\.js)"/.exec(page)?.[1];
  if (script) {
    const { headers, status } = await askUntilThere(() => get(script), pause);
    const type = headers.get('Content-Type') ?? '';
    expect(status === 200 && type.includes('javascript'), 'The script of the page is missing');
    const caching = headers.get('Cache-Control') ?? '';
    expect(caching.includes('immutable'), 'Scripts are downloaded again at every visit');
  } else {
    problems.push('The page has no script');
  }
  const missing = await get('/assets/none.js');
  expect(missing.status === 404, `A file that does not exist is answered with ${missing.status}`);

  problems.push(...(await findProblemsForAi(get, address.origin)));

  if (address.protocol === 'https:') {
    const plain = new URL('/api/v1/health', address);
    plain.protocol = 'http:';
    const { status } = await get(plain.href);
    expect(status >= 300, 'The server also answers without encryption');
  }

  if (problems.length > 0) {
    throw new Error(
      `The published app has problems:\n${problems.map((text) => `  - ${text}`).join('\n')}`,
    );
  }
  return notes;
}

/**
 * Looks at the public address of Render as a stranger does. What it says there comes from HaoStudy, so it shows that both are connected, and that nothing
 * else of HaoStudy can be reached through it.
 */
export async function checkRender(address: URL, pause = RENDER_PAUSE): Promise<void> {
  let problem: string | null = null;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    if (attempt > 1) await wait(pause);
    problem = await findProblemOfRender(address);
    if (!problem) return;
  }
  throw new Error(`Links to pages of Render do not work: ${problem}`);
}

async function findProblemOfRender(address: URL): Promise<string | null> {
  const ask = (path: string, init?: RequestInit) =>
    fetch(new URL(path, address), { headers: HEADERS, redirect: 'manual', ...init });
  try {
    for (const path of ['/', '/api/v1/health']) {
      const answer = await ask(path);
      const isRight = answer.status === 404 && (await answer.text()).includes(NOTHING_HERE);
      if (!isRight) return `${path} is answered with ${answer.status}`;
    }
    // Private pages save there what he ticks. This is refused, because it has no token, but in a way that a page can hear.
    const { status, headers } = await ask(MEMORY_PATH, { method: 'POST', body: '{}' });
    const isHeard = headers.get('Access-Control-Allow-Origin') === '*';
    return status === 404 && isHeard ? null : 'private pages cannot save what he ticks in them';
  } catch (error) {
    return reasonOf(error);
  }
}

async function waitForVersion(
  get: (path: string) => Promise<Response>,
  commit: string | undefined,
  pause: number,
): Promise<Health> {
  let problem = '';
  let inARow = 0;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    if (attempt > 1) await wait(pause);
    const health = await readHealth(get);
    if (typeof health === 'string') {
      problem = health;
    } else if (commit && !commit.startsWith(health.commit)) {
      problem = `version ${health.commit} instead of ${commit}`;
    } else {
      inARow++;
      if (!commit || inARow === IN_A_ROW) return health;
      continue;
    }
    inARow = 0;
  }
  if (problem === 'ENOTFOUND') throw new AddressError();
  throw new Error(
    `The server does not run the expected version. The last answer that was wrong: ${problem}`,
  );
}

async function askUntilThere(ask: () => Promise<Response>, pause: number): Promise<Response> {
  let answer = await ask();
  for (let attempt = 1; answer.status !== 200 && attempt < FILE_ATTEMPTS; attempt++) {
    await wait(pause);
    answer = await ask();
  }
  return answer;
}

/** What the server says about itself, or what came instead of that. */
async function readHealth(get: (path: string) => Promise<Response>): Promise<Health | string> {
  try {
    const answer = await get('/api/v1/health');
    return answer.ok ? ((await answer.json()) as Health) : `status ${answer.status}`;
  } catch (error) {
    return reasonOf(error);
  }
}

/** Without the address, which the complete message of the cause names. */
function reasonOf(error: unknown): string {
  const { cause, message } = error as Error & { cause?: { code?: string } };
  return cause?.code ?? message;
}

/** The complete policy is tested before a release (tests/e2e/security.spec.ts). This finds out whether it is sent at all. */
function findMissingProtection(headers: Headers): string[] {
  const expected = {
    'Content-Security-Policy': /default-src 'none'.*frame-ancestors 'none'/,
    'Strict-Transport-Security': /max-age=\d{8}/,
    'X-Content-Type-Options': /^nosniff$/,
    'X-Robots-Tag': /noindex/,
  };
  return Object.entries(expected)
    .filter(([name, pattern]) => !pattern.test(headers.get(name) ?? ''))
    .map(([name]) => `the header ${name} is missing or wrong`);
}

/** Whether an AI finds out how to sign in. It is not tried, because that would write something. */
async function findProblemsForAi(
  get: (path: string) => Promise<Response>,
  origin: string,
): Promise<string[]> {
  const problems: string[] = [];
  const resource = '/.well-known/oauth-protected-resource/mcp';
  for (const [path, name, expected] of [
    [resource, 'resource', `${origin}/mcp`],
    ['/.well-known/oauth-authorization-server', 'issuer', origin],
  ] as const) {
    const said = await readJson(await get(path));
    if (!said) problems.push(`${path} is not there`);
    else if (said[name] !== expected) problems.push(`${path} names another address`);
  }
  const { status, headers } = await get('/mcp');
  if (status !== 401) problems.push(`/mcp answers ${status} to an AI that has not signed in`);
  else if (!headers.get('WWW-Authenticate')?.includes(`resource_metadata="${origin}${resource}"`))
    problems.push('/mcp does not say how to sign in');

  // Some AIs look for other addresses there first, and would take the page for an answer.
  const other = await get('/.well-known/none');
  if (other.status !== 404) problems.push(`/.well-known/none is answered with ${other.status}`);

  const page = await get('/connect');
  if (!page.ok || !(await page.text()).includes('id="root"'))
    problems.push('/connect is not the page of the app');
  if (page.headers.get('Cross-Origin-Opener-Policy') !== 'unsafe-none')
    problems.push('/connect cannot answer the window of an AI that has opened it');
  return problems;
}

async function readJson(answer: Response): Promise<Record<string, unknown> | null> {
  try {
    return answer.ok ? ((await answer.json()) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

if (process.argv[1] === import.meta.filename) {
  const [address, commit] = process.argv.slice(2);
  if (!address) {
    console.error('Usage: node tools/release/smoke-test.ts <address> [commit]');
    process.exit(2);
  }
  try {
    const notes = await checkServer(new URL(address), { commit });
    // Elsewhere, for example on this computer, Render has no address of its own.
    if (address.includes('.workers.dev')) await checkRender(renderAddress(new URL(address)));
    process.stdout.write(['Everything is as it should be.', ...notes, ''].join('\n'));
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}
