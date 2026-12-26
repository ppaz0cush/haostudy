import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, test, type Page } from '@playwright/test';

/** `npm start` and the tools as the user has them, with a folder of their own instead of the user's data. */
const folder = mkdtempSync(join(tmpdir(), 'haostudy-e2e-'));
const TOOL = ['--disable-warning=ExperimentalWarning', 'tools/cli.ts'];
const run = (...words: string[]) => promisify(execFile)(process.execPath, [...TOOL, ...words]);
const running = new Set<() => Promise<void>>();

test.setTimeout(240_000);
test.afterAll(async () => {
  for (const stop of running) await stop();
  rmSync(folder, { recursive: true, force: true });
});

async function freePort(): Promise<string> {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  return String(port);
}

async function start(
  data: string,
  port: string,
): Promise<{ url: string; stop: () => Promise<void> }> {
  const app = spawn(process.execPath, [...TOOL, 'start', '--data', data, '--port', port]);
  const stop = async () => {
    running.delete(stop);
    if (app.exitCode !== null) return;
    app.kill('SIGINT');
    await once(app, 'exit');
  };
  running.add(stop);
  let said = '';
  await new Promise<void>((resolve, reject) => {
    const listen = (text: Buffer) => {
      said += String(text);
      if (said.includes('HaoStudy is running')) resolve();
    };
    app.stdout.on('data', listen);
    app.stderr.on('data', listen);
    app.once('exit', () => reject(new Error(said)));
  });
  return { url: `http://localhost:${port}`, stop };
}

async function choosePassword(page: Page): Promise<void> {
  await expect(page.getByText('Choose a password')).toBeVisible();
  await page.getByRole('textbox', { name: /password/i }).fill('correct horse battery');
  await page.getByRole('button', { name: 'Continue' }).click();
}

const idea = (page: Page) => page.getByRole('row', { name: /My first idea/ });

test('what was written is there after a restart, and a backup brings it to a new computer', async ({
  page,
  browser,
}) => {
  const data = join(folder, 'mine');
  const port = await freePort();
  const first = await start(data, port);
  await page.goto(`${first.url}/knowledge`);
  await choosePassword(page);
  await page.getByRole('button', { name: /Start empty/ }).click();
  await page.getByRole('button', { name: 'New concept' }).first().click();
  await page.keyboard.type('My first idea');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+s');
  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'saved');
  await page.request.post(`${first.url}/api/v1/account/sign-in`, { data: { wrong: true } });
  await first.stop();
  expect(readFileSync(join(data, 'errors.log'), 'utf8')).toMatch(
    /^20\S+Z {"requestId":.*bad_request/,
  );
  // The runtime can also record every request, which would fill the disk over the years.
  expect(readdirSync(join(data, 'state', 'v3'))).not.toContain('observability');

  const second = await start(data, port);
  const again = await run('start', '--data', data, '--port', port);
  expect(again.stdout).toContain('is running already');
  const errors: string[] = [];
  page.on('console', (message) => {
    const { url } = message.location();
    if (message.type() === 'error' && url.startsWith(second.url)) errors.push(message.text());
  });
  // At the same address, the browser is still signed in.
  await page.goto(`${second.url}/knowledge`);
  await expect(idea(page)).toBeVisible();
  expect(errors).toEqual([]);
  await page.goto(`${second.url}/settings/data`);
  const backups = page.getByRole('region', { name: 'Backup', exact: true });
  const folderField = backups.getByRole('textbox', { name: 'Second folder' });
  await folderField.fill(join(folder, 'missing', 'OneDrive'));
  await folderField.press('Enter');
  await expect(backups.getByRole('alert')).toContainText('does not exist');
  await folderField.fill(join(folder, 'OneDrive'));
  await folderField.press('Enter');
  await expect(backups.getByText(/^Last made/)).toBeVisible({ timeout: 60_000 });
  await expect(backups.getByText(/^Has the backup of/)).toBeVisible();
  expect(readdirSync(join(folder, 'OneDrive'))).toHaveLength(1);

  const backup = await run('backup', '--from', data, '--json');
  const { file } = JSON.parse(backup.stdout) as { file: string };
  await second.stop();

  const computer = join(folder, 'new computer');
  await run('restore', file, '--data', computer);
  const third = await start(computer, await freePort());
  const other = await (await browser.newContext()).newPage();
  await other.goto(`${third.url}/knowledge`);
  // A backup contains no password, so the new computer gets one of its own.
  await choosePassword(other);
  await expect(idea(other)).toBeVisible();
  await other.context().close();
});
