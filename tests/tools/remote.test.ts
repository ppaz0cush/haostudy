import { readdirSync } from 'node:fs';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { buffer } from 'node:stream/consumers';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { Report } from '../../tools/command.ts';
import { backup } from '../../tools/commands/backup.ts';
import type { DataFolder } from '../../tools/data/folder.ts';
import { openRuntime, type Runtime } from '../../tools/data/runtime.ts';
import { serve } from '../../tools/data/server.ts';
import { withSource } from '../../tools/places.ts';
import { compare } from '../../tools/stored/compare.ts';
import { createSession } from '../../server/auth/sessions.ts';
import { filledData, temporaryFolder } from './temporary-data.ts';

type Disturb = (url: URL, runtime: Runtime) => Promise<Response | void>;

async function listen(answer: RequestListener): Promise<string> {
  const server = createServer(answer).listen(0);
  onTestFinished(() => void server.close());
  return `http://localhost:${(server.address() as AddressInfo).port}`;
}

/** The server of the app at a real port, with a key in the environment. */
async function published(data: DataFolder, disturb: Disturb = async () => {}): Promise<string> {
  const runtime = await openRuntime(data.state);
  onTestFinished(() => runtime.close());
  const { token } = await createSession(runtime.db, 'key', 'Backup');
  vi.stubEnv('HAOSTUDY_KEY', token);
  const app = serve(runtime);
  return listen(async (request, response) => {
    const url = new URL(request.url!, `http://${request.headers.host}`);
    const content = await buffer(request);
    const answer =
      (await disturb(url, runtime)) ??
      (await app(
        new Request(url, {
          method: request.method!,
          headers: request.headers as Record<string, string>,
          body: content.length > 0 ? new Uint8Array(content) : null,
        }),
        {},
      ));
    response.writeHead(answer.status, Object.fromEntries(answer.headers));
    response.end(new Uint8Array(await answer.arrayBuffer()));
  });
}

const backUp = (from: string, to = temporaryFolder().path) =>
  backup.run({
    words: [],
    option: (name) => ({ from, to })[name],
    has: () => false,
  }) as Promise<Report>;

const isSame = (address: string, folder: DataFolder) =>
  withSource(address, (there) =>
    withSource(folder.path, async (here) => (await compare(there, here, 'everything')).isSame),
  );

afterEach(() => vi.unstubAllEnvs());

describe('a backup of the published app', () => {
  it('contains everything, and needs only a key', async () => {
    const data = await filledData();
    const address = await published(data);
    const { path } = temporaryFolder();
    const { isFine, data: result } = await backUp(address, path);
    expect(isFine).toBe(true);
    const { file, verification } = result as { file: string; verification: { passed: string[] } };
    expect(verification.passed).toHaveLength(5);
    expect(readdirSync(path).map((name) => `${path}/${name}`)).toEqual([file]);
  });

  it('is from one moment, although somebody saves meanwhile', async () => {
    const data = await filledData();
    let saved = 0;
    const address = await published(data, async ({ pathname }, { db }) => {
      if (!pathname.endsWith('/tables/questions') || saved > 0) return;
      saved++;
      await db.batch([
        db.prepare("UPDATE concepts SET title = 'Written meanwhile'"),
        db.prepare("UPDATE workspaces SET head = 'another' WHERE status = 'current'"),
      ]);
    });
    expect(await isSame(address, data)).toBe(true);
    expect(saved).toBe(1);
  });

  it('is refused when somebody saves all the time', async () => {
    const address = await published(await filledData(), async ({ pathname }, { db }) => {
      if (!pathname.endsWith('/tables/questions')) return;
      await db.prepare('UPDATE workspaces SET revision = revision + 1').run();
    });
    await expect(backUp(address)).rejects.toThrow('again and again');
  });

  it('asks for less when the server has no time for a page', async () => {
    const data = await filledData();
    let refused = 0;
    const address = await published(data, async ({ searchParams }) => {
      if (Number(searchParams.get('limit')) <= 3 || searchParams.get('limit') === '5000') return;
      refused++;
      return new Response('error code: 1102', { status: 503 });
    });
    expect(await isSame(address, data)).toBe(true);
    expect(refused).toBeGreaterThan(0);
  });
});

describe('an address that cannot be read', () => {
  it('is explained: a key is missing or not valid', async () => {
    const address = await published(await filledData());
    vi.stubEnv('HAOSTUDY_KEY', 'hsk_wrong');
    await expect(backUp(address)).rejects.toThrow('does not accept this key');
    vi.stubEnv('HAOSTUDY_KEY', '');
    await expect(backUp(address)).rejects.toThrow('HAOSTUDY_KEY');
  });

  it('never gets the key when others could read it on the way', async () => {
    vi.stubEnv('HAOSTUDY_KEY', 'hsk_secret');
    await expect(backUp('http://haostudy.example')).rejects.toThrow('Use https');
  });

  // Cloudflare refuses some programs that do not say who they are, with error 1010.
  it('hears who is asking', async () => {
    vi.stubEnv('HAOSTUDY_KEY', 'hsk_secret');
    const names: (string | undefined)[] = [];
    const address = await listen((request, response) => {
      names.push(request.headers['user-agent']);
      response.writeHead(404).end();
    });
    await expect(backUp(address)).rejects.toThrow('404');
    expect(names).toEqual(['HaoStudy tools']);
  });

  it('is explained: another program', async () => {
    vi.stubEnv('HAOSTUDY_KEY', 'hsk_secret');
    const address = await listen((_, response) => response.writeHead(404).end('<html>'));
    await expect(backUp(address)).rejects.toThrow('404');
  });
});
