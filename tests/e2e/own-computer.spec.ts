import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, test, type Page } from '@playwright/test';

/** `npm start` and the tools as the user has them, with a folder of their own instead of the user's data. */
const folder = mkdtempSync(join(tmpdir(), 'haostudy-e2e-'));
const TOOL = ['--disable-warning=ExperimentalWarning', 'tools/cli.ts'];
const run = (...words: string[]) => promisify(execFile)(process.execPath, [...TOOL, ...words]);
const git = (cwd: string, ...words: string[]) =>
  promisify(execFile)('git', ['-c', 'core.hooksPath=/dev/null', ...words], { cwd });
const running = new Set<() => Promise<void>>();

// One after the other: Vite notes in `.wrangler/deploy` what it has built last, and two starts at once would mix that up.
test.describe.configure({ mode: 'default', timeout: 240_000 });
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

/** With a project, as the user does it: only what is committed there opens the data. */
async function start(
  data: string,
  port: string,
  project?: string,
): Promise<{ url: string; stop: () => Promise<void> }> {
  const words = [...TOOL, 'start', '--port', port, ...(project ? [] : ['--data', data])];
  const app = spawn(process.execPath, words, {
    cwd: project,
    env: { ...process.env, HAOSTUDY_DATA: data },
  });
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

/** Opens the app for the first time and writes the first concept, which is open in the side panel then. */
async function begin(page: Page, url: string): Promise<void> {
  await page.goto(`${url}/knowledge`);
  await choosePassword(page);
  await page.getByRole('button', { name: /Start empty/ }).click();
  await addConcept(page, 'My first idea');
  await page.keyboard.press('Control+s');
  await expect(phase(page)).toHaveAttribute('data-phase', 'saved');
}

async function addConcept(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'New concept' }).first().click();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
}

const phase = (page: Page) => page.locator('[data-phase]');
const idea = (page: Page) => page.getByRole('row', { name: /My first idea/ });

test('what was written is there after a restart, and a backup brings it to a new computer', async ({
  page,
  browser,
}) => {
  const data = join(folder, 'mine');
  const port = await freePort();
  const first = await start(data, port);
  await begin(page, first.url);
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

test('the app is stopped while the user goes on, and has everything when it is back', async ({
  page,
}) => {
  const data = join(folder, 'stopped');
  const port = await freePort();
  const first = await start(data, port);
  await begin(page, first.url);
  await first.stop();
  let attempts = 0;
  page.on('requestfailed', () => attempts++);

  const editor = page.locator('.bn-editor');
  await editor.click();
  await page.keyboard.type('Written while it was stopped.');
  await page.evaluate(async () => {
    const image = document.createElement('canvas');
    const blob = await new Promise<Blob | null>((resolve) => image.toBlob(resolve));
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([blob!], 'picture.png', { type: 'image/png' }));
    const options = { bubbles: true, cancelable: true, clipboardData };
    document.activeElement!.dispatchEvent(new ClipboardEvent('paste', options));
  });
  await expect(editor.locator('img')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('could not be saved');
  await addConcept(page, 'My second idea');
  await idea(page).getByRole('link').click();
  await expect(editor).toContainText('Written while it was stopped.');
  const before = attempts;
  await expect.poll(() => attempts, { timeout: 30_000 }).toBeGreaterThan(before + 2);

  const second = await start(data, port);
  // Nobody has to do anything.
  await expect(phase(page)).toHaveAttribute('data-phase', 'saved', { timeout: 40_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.reload();
  await expect(editor).toContainText('Written while it was stopped.');
  await expect(editor.locator('img')).toHaveJSProperty('naturalWidth', 300);
  await expect(page.getByRole('row', { name: /My second idea/ })).toBeVisible();
  await second.stop();
});

/** This project as it is now, committed on “main”. */
async function copyProject(): Promise<string> {
  const project = join(folder, 'project');
  const { stdout } = await git('.', 'ls-files', '-z', '--cached', '--others', '--exclude-standard');
  for (const file of stdout.split('\0').filter((name) => name && existsSync(name)))
    cpSync(file, join(project, file), { recursive: true, verbatimSymlinks: true });
  await git(project, 'init', '--quiet', '--initial-branch=main');
  await git(project, 'config', 'user.name', 'Agent');
  await git(project, 'config', 'user.email', 'agent@example.com');
  await git(project, 'add', '--all');
  await git(project, 'commit', '--quiet', '--message', 'feat: the first version');
  return project;
}

test('a new version waits for a click, and the user goes on writing meanwhile', async ({
  page,
}) => {
  const project = await copyProject();
  const app = await start(join(folder, 'updated'), await freePort(), project);
  await begin(page, app.url);
  await expect(page.getByRole('link', { name: 'New version' })).toHaveCount(0);
  await git(project, 'commit', '--allow-empty', '--message', 'feat(boards): cards can dance');

  const settings = await page.context().newPage();
  await settings.goto(`${app.url}/knowledge`);
  await settings.getByRole('link', { name: 'New version' }).click();
  await expect(settings.getByRole('region', { name: 'New', exact: true })).toHaveText(
    /Cards can dance/,
  );
  const alarms: string[] = [];
  await page.exposeFunction('noteAlarm', (text: string) => alarms.push(text));
  await page.evaluate(() => {
    new MutationObserver(() => {
      const alarm = document.querySelector('[role=alert]')?.textContent;
      if (alarm) (window as unknown as { noteAlarm: (text: string) => void }).noteAlarm(alarm);
    }).observe(document.body, { childList: true, subtree: true });
  });
  await settings.getByRole('button', { name: 'Update' }).click();
  const reload = page.getByRole('button', { name: 'Reload for the new version' });
  const editor = page.locator('.bn-editor');
  await editor.click();
  let written = '';
  for (let word = 1; !(await reload.isVisible()); word++) {
    written += `word ${word} `;
    await page.keyboard.type(`word ${word} `, { delay: 30 });
  }
  expect(alarms).toEqual([]);
  // Where the user has asked for it, the page reloads by itself.
  await expect(settings.getByText(/^There is nothing newer/)).toBeVisible();
  await expect(settings.getByRole('button', { name: 'Go back' })).toBeVisible();
  await page.keyboard.type('and the last letters');
  await reload.click();
  await expect(reload).toHaveCount(0);
  await expect(editor).toHaveText(`${written}and the last letters`);
  await app.stop();
});
