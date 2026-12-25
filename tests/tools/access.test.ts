import { spawn } from 'node:child_process';
import { text } from 'node:stream/consumers';
import { expect, it, onTestFinished } from 'vitest';
import { deriveProof, type PasswordParameters } from '@/contract';
import { REPOSITORY, type DataFolder } from '../../tools/data/folder.ts';
import { takeLock } from '../../tools/data/lock.ts';
import { serve } from '../../tools/data/server.ts';
import { temporaryData, temporaryFolder, withRuntime } from './temporary-data.ts';

/** As a person or a program calls it, with what is typed. */
async function run(folder: DataFolder, words: string[], typed = '') {
  const tool = spawn(process.execPath, ['tools/cli.ts', ...words, '--data', folder.path], {
    cwd: REPOSITORY,
  });
  tool.stdin.end(typed);
  const [output, problem, code] = await Promise.all([
    text(tool.stdout),
    text(tool.stderr),
    new Promise((resolve) => tool.once('close', resolve)),
  ]);
  return { output, problem, code };
}

/** Uses the server with this data in the same way as a browser or a program. */
const ask = (folder: DataFolder, path: string, body?: object, key?: string) =>
  withRuntime(folder, async (runtime) => {
    const headers = new Headers({
      'Content-Type': 'application/json',
      Origin: 'http://localhost',
    });
    if (key) headers.set('Authorization', `Bearer ${key}`);
    const request = new Request(`http://localhost/api/v1${path}`, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : null,
    });
    const response = await serve(runtime)(request, {});
    return { status: response.status, answer: await response.json() };
  });

async function signIn(folder: DataFolder, password: string): Promise<number> {
  const { answer } = await ask(folder, '/account');
  const { password: parameters } = answer as { password: PasswordParameters };
  const proof = await deriveProof(password, parameters);
  return (await ask(folder, '/account/sign-in', { proof })).status;
}

it('sets a new password when the old one was forgotten, also after too many attempts', async () => {
  const folder = await temporaryData();
  expect((await run(folder, ['password'], 'the first password\n')).code).toBe(0);
  expect(await signIn(folder, 'the first password')).toBe(200);
  await withRuntime(folder, ({ db }) =>
    db.batch(
      Array.from({ length: 10 }, () =>
        db.prepare("INSERT INTO failed_sign_ins (client, at) VALUES ('local', '2999')"),
      ),
    ),
  );
  expect(await signIn(folder, 'the first password')).toBe(429);

  expect(await run(folder, ['password'], 'too short\n')).toMatchObject({
    code: 2,
    problem: expect.stringContaining('at least 12') as string,
  });
  const { code, output } = await run(folder, ['password'], 'Mật khẩu mới 🙂\n');
  expect(code).toBe(0);
  expect(output).not.toContain('Mật khẩu');
  expect(await signIn(folder, 'the first password')).toBe(403);
  expect(await signIn(folder, 'Mật khẩu mới 🙂')).toBe(200);
});

it('creates a key that a program can use', async () => {
  const folder = await temporaryData();
  const { output } = await run(folder, ['create-key', 'My', 'agent', '--json']);
  const { key, name } = JSON.parse(output) as { key: string; name: string };
  expect(name).toBe('My agent');
  expect((await ask(folder, '/settings', undefined, key)).status).toBe(200);
});

it('changes nothing while the app is running, and creates nothing where no data is', async () => {
  const folder = await temporaryData();
  onTestFinished(takeLock(folder)!);
  expect((await run(folder, ['create-key', 'Agent'])).problem).toContain('Stop it first');
  const empty = temporaryFolder();
  expect((await run(empty, ['password'], 'a long password\n')).problem).toContain('no data');
});
