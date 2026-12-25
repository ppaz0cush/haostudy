import { readdirSync } from 'node:fs';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { noteBackup, tellStoppedApp } from '../../tools/backup/last-backup.ts';
import type { Report } from '../../tools/command.ts';
import { backup } from '../../tools/commands/backup.ts';
import { health } from '../../tools/commands/health.ts';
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

const run = (command: typeof backup, from: string) =>
  command.run({
    words: [],
    option: (name) => (name === 'from' ? from : undefined),
    has: () => false,
  }) as Promise<Report>;

const isSame = (address: string, folder: DataFolder) =>
  withSource(address, (there) =>
    withSource(folder.path, async (here) => (await compare(there, here, 'everything')).isSame),
  );

let home: string;

beforeEach(() => {
  home = temporaryFolder().path;
  vi.stubEnv('HAOSTUDY_DATA', home);
  return () => vi.unstubAllEnvs();
});

describe('a backup of the published app', () => {
  it('contains everything, needs only a key, and the app knows about it', async () => {
    const data = await filledData();
    const address = await published(data);
    const problems = async () => {
      const { checks } = (await run(health, address)).data as {
        checks: { name: string; isFine: boolean }[];
      };
      return checks.filter(({ isFine }) => !isFine).map(({ name }) => name);
    };
    expect(await problems()).toEqual(['Last backup']);

    const { isFine, data: result } = await run(backup, address);
    expect(isFine).toBe(true);
    const { file, verification } = result as { file: string; verification: { passed: string[] } };
    expect(verification.passed).toHaveLength(5);
    const folder = join(home, 'servers', address.replace(/.*\/\/(.*):/, '$1-'), 'backups');
    expect(readdirSync(folder).map((name) => join(folder, name))).toEqual([file]);

    await withSource(address, async ({ db }) => {
      expect(db.prepare('SELECT name FROM settings').all()).toEqual([{ name: 'last-backup.at' }]);
      expect(db.prepare('SELECT * FROM sessions').all()).toEqual([]);
    });
    expect(await problems()).toEqual([]);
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
    await expect(run(backup, address)).rejects.toThrow('again and again');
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
    await expect(run(backup, address)).rejects.toThrow('does not accept this key');
    vi.stubEnv('HAOSTUDY_KEY', '');
    await expect(run(backup, address)).rejects.toThrow('HAOSTUDY_KEY');
  });

  it('never gets the key when others could read it on the way', async () => {
    vi.stubEnv('HAOSTUDY_KEY', 'hsk_secret');
    await expect(run(backup, 'http://haostudy.example')).rejects.toThrow('Use https');
  });

  // Cloudflare refuses some programs that do not say who they are, with error 1010.
  it('hears who is asking', async () => {
    vi.stubEnv('HAOSTUDY_KEY', 'hsk_secret');
    const names: (string | undefined)[] = [];
    const address = await listen((request, response) => {
      names.push(request.headers['user-agent']);
      response.writeHead(404).end();
    });
    await expect(run(backup, address)).rejects.toThrow('404');
    expect(names).toEqual(['HaoStudy tools']);
  });

  it('is explained: another program', async () => {
    vi.stubEnv('HAOSTUDY_KEY', 'hsk_secret');
    const address = await listen((_, response) => response.writeHead(404).end('<html>'));
    await expect(run(backup, address)).rejects.toThrow('404');
    expect((await run(health, address)).isFine).toBe(false);
  });
});

it('tells the app on this computer about its last backup, but never goes back in time', async () => {
  const data = await filledData();
  const told = async (at: string) => {
    noteBackup(data.path, { at, file: 'backup.zip' });
    await tellStoppedApp(data);
    return withSource(
      data.path,
      async ({ db }) =>
        JSON.parse(String(db.prepare('SELECT value FROM settings').get()!.value)) as string,
    );
  };
  expect(await told('2026-12-25T10:00:00.000Z')).toBe('2026-12-25T10:00:00.000Z');
  expect(await told('2026-12-24T10:00:00.000Z')).toBe('2026-12-25T10:00:00.000Z');
});
