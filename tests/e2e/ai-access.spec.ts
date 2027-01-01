import type { Page } from '@playwright/test';
import { expect, test, visit } from './fixtures';
import type { Database } from './server.ts';

const PASSWORD = 'correct horse battery';

const list = (page: Page) => page.getByRole('region', { name: 'Who has access' });
const row = (page: Page, text: string) =>
  list(page).getByRole('listitem').filter({ hasText: text });
const choice = (page: Page, text: string, permission: 'Read only' | 'Read and write') =>
  row(page, text).getByRole('radio', { name: permission });

interface Ai {
  id: string;
  name: string;
  permission?: 'read' | 'write';
  address?: string | null;
  createdAt: string;
  lastUsedAt?: string;
}

/** As if the user had let them in. */
async function addAis(db: Database, ais: readonly Ai[]): Promise<void> {
  const insert = `INSERT INTO sessions (id, token_hash, kind, name, permission, address, created_at, last_used_at, expires_at)
    VALUES (?1, ?1, 'ai', ?2, ?3, ?4, ?5, ?6, '2999-01-01T00:00:00.000Z')`;
  await db.batch(
    ais.map(
      ({ id, name, permission = 'read', address = null, createdAt, lastUsedAt = createdAt }) =>
        db.prepare(insert).bind(id, name, permission, address, createdAt, lastUsedAt),
    ),
  );
}

const CHATGPT = { name: 'ChatGPT', address: 'chatgpt.com' };
const OLD: Ai = { ...CHATGPT, id: 'ses_old', createdAt: '2026-01-05T10:00:00.000Z' };
const NEW: Ai = {
  ...CHATGPT,
  id: 'ses_new',
  permission: 'write',
  createdAt: '2026-02-05T10:00:00.000Z',
  lastUsedAt: '2026-02-07T10:00:00.000Z',
};
const PROGRAM: Ai = {
  id: 'ses_program',
  name: `Trợ lý học tập 🧠 <b>${'rấtdài'.repeat(20)}`.slice(0, 100),
  createdAt: '2026-02-01T10:00:00.000Z',
  lastUsedAt: '2026-02-06T10:00:00.000Z',
};

test.describe('the list', () => {
  test.beforeEach(async ({ page, server }) => {
    await addAis(server.db, [OLD, PROGRAM, NEW]);
    await page.goto('/settings/ai');
    await expect(list(page).getByRole('listitem')).toHaveCount(3);
  });

  test('shows every AI, the latest use first, and tells two with the same name apart', async ({
    page,
    server,
  }) => {
    const [first, second, third] = await list(page).getByRole('listitem').all();
    await expect(first!).toContainText('AI at chatgpt.com · Last used');
    await expect(first!).toContainText('Since Feb 5, 2026');
    await expect(first!.getByRole('radio', { checked: true })).toHaveText('Read and write');
    await expect(second!).toContainText(PROGRAM.name);
    await expect(second!).toContainText('AI on your computer');
    await expect(third!).toContainText('Never used');
    await expect(third!.getByRole('radio', { checked: true })).toHaveText('Read only');

    await list(page)
      .getByRole('button', { name: /^Disconnect ChatGPT, since Jan 5, 2026/ })
      .click();
    const question = page.getByRole('dialog', { name: 'Disconnect “ChatGPT”?' });
    await expect(question).toContainText('Connected on Jan 5, 2026');
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(list(page).getByRole('listitem')).toHaveCount(3);

    await row(page, 'Jan 5').getByRole('button').click();
    await question.getByRole('button', { name: 'Disconnect' }).click();
    await expect(list(page).getByRole('listitem')).toHaveCount(2);
    const { results } = await server.db
      .prepare("SELECT id FROM sessions WHERE kind = 'ai' ORDER BY id")
      .all();
    expect(results.map(({ id }) => id)).toEqual(['ses_new', 'ses_program']);
  });

  test('a long name without spaces fits into a narrow window', async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 800 });
    for (const item of await list(page).getByRole('listitem').all()) {
      const hidden = await item.evaluate(
        ({ scrollWidth, clientWidth }) => scrollWidth - clientWidth,
      );
      expect(hidden).toBe(0);
      const button = (await item.getByRole('button').boundingBox())!;
      expect(button.x + button.width).toBeLessThanOrEqual(700);
    }
  });

  test('always shows what the server has, also after a change in another tab', async ({
    page,
    context,
  }) => {
    const another = await context.newPage();
    await another.goto('/settings/ai');
    await expect(choice(another, 'Jan 5', 'Read only')).toBeChecked();

    await choice(page, 'Jan 5', 'Read only').focus();
    await page.keyboard.press('ArrowRight');
    await expect(choice(page, 'Jan 5', 'Read and write')).toBeChecked();
    await expect(choice(page, 'Jan 5', 'Read and write')).toBeFocused();
    // The user comes back to the other tab.
    await another.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(choice(another, 'Jan 5', 'Read and write')).toBeChecked();

    await row(page, 'Jan 5').getByRole('button').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click();
    await expect(row(page, 'Jan 5')).toHaveCount(0);
    // The other tab does not know yet that it is gone.
    await choice(another, 'Jan 5', 'Read only').click();
    const problem = another.getByRole('dialog', { name: '“ChatGPT” could not be changed' });
    await expect(problem).toContainText('does not exist any more');
    await another.keyboard.press('Enter');
    await expect(list(another).getByRole('listitem')).toHaveCount(2);
  });

  test('what was disconnected elsewhere can be disconnected here as well', async ({
    page,
    server,
  }) => {
    await server.db.prepare("DELETE FROM sessions WHERE id = 'ses_old'").run();
    await row(page, 'Jan 5').getByRole('button').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click();
    await expect(list(page).getByRole('listitem')).toHaveCount(2);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test.describe('when the server cannot be asked', () => {
    test.use({ allowErrors: /status of 503|ERR_INTERNET_DISCONNECTED/ });

    test('says so, and never shows a choice that is not saved', async ({ page, context }) => {
      await page.route('**/account/access/*', (route) =>
        route.fulfill({ status: 503, json: { error: { code: 'internal', message: 'Too busy' } } }),
      );
      await choice(page, 'Jan 5', 'Read and write').click();
      await expect(page.getByRole('dialog')).toContainText('“ChatGPT” could not be changed');
      await page.keyboard.press('Enter');
      await expect(choice(page, 'Jan 5', 'Read only')).toBeChecked();
      await row(page, 'Jan 5').getByRole('button').click();
      await page.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click();
      await expect(page.getByRole('dialog')).toContainText('“ChatGPT” could not be disconnected');
      await page.keyboard.press('Enter');
      await expect(row(page, 'Jan 5')).toBeVisible();

      await page.unroute('**/account/access/*');
      await context.setOffline(true);
      await choice(page, 'Feb 5', 'Read only').click();
      await expect(page.getByRole('dialog')).toContainText('The server is not reachable');
      await page.keyboard.press('Enter');
      // Nobody knows now what is true. What does not need the server stays.
      await expect(list(page).getByRole('alert')).toContainText('The server is not reachable');
      await expect(list(page).getByRole('listitem')).toHaveCount(0);
      await expect(page.getByLabel('Address for AIs', { exact: true })).toBeVisible();
      await context.setOffline(false);
      await expect(choice(page, 'Feb 5', 'Read and write')).toBeChecked();
    });
  });
});

test.describe('a new key', () => {
  test.use({ allowErrors: /status of 403/ });

  test.beforeEach(async ({ page, server }) => {
    await server.setPassword(PASSWORD);
    await page.goto('/settings/ai');
    await expect(list(page)).toContainText('Only you have access');
    await page.getByRole('button', { name: 'New key…' }).click();
    await page.keyboard.type('Weekly report');
    await page.keyboard.press('Tab');
  });

  const readKey = (page: Page) => page.getByLabel('Key', { exact: true }).inputValue();

  /** What a program with the key gets. */
  async function send(url: string, key: string, method: string, body?: object): Promise<number> {
    const response = await fetch(`${url}/api/v1/concepts/cpt_cache`, {
      method,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : null,
    });
    return response.status;
  }

  test('may only read at first, and may change something from the moment the user allows it', async ({
    page,
    server,
  }) => {
    await expect(page.getByRole('radio', { name: 'Read only' })).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.type('something else');
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('alert')).toContainText('The password is not correct');
    await page.keyboard.type(PASSWORD);
    await page.keyboard.press('Enter');
    await expect(dialog).toContainText('Whoever has it can read everything here');
    const key = await readKey(page);
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(row(page, 'Weekly report')).toContainText('Key · Never used');

    expect(await send(server.url, key, 'GET')).toBe(200);
    expect(await send(server.url, key, 'PATCH', { title: 'Not allowed' })).toBe(403);
    await choice(page, 'Weekly report', 'Read and write').click();
    await expect(choice(page, 'Weekly report', 'Read and write')).toBeChecked();
    expect(await send(server.url, key, 'PATCH', { title: 'Tủ lạnh 🧊' })).toBe(200);
    await choice(page, 'Weekly report', 'Read only').click();
    await expect(choice(page, 'Weekly report', 'Read only')).toBeChecked();
    expect(await send(server.url, key, 'PATCH', { title: 'Not allowed' })).toBe(403);

    await page.reload();
    await expect(row(page, 'Weekly report')).toContainText('Last used just now');
    await expect(choice(page, 'Weekly report', 'Read only')).toBeChecked();
    // Nobody can see the key again.
    expect(await page.content()).not.toContain(key);

    await row(page, 'Weekly report').getByRole('button').click();
    await page
      .getByRole('dialog', { name: 'Delete the key “Weekly report”?' })
      .getByRole('button', { name: 'Delete key' })
      .click();
    await expect(list(page)).toContainText('Only you have access');
    expect(await send(server.url, key, 'GET')).toBe(401);
  });

  test('may change something from the beginning if the user wants it, and can be copied', async ({
    page,
    context,
    server,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Tab');
    await page.keyboard.type(PASSWORD);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toContainText('can read and change everything here');
    const key = await readKey(page);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Copy: Key' })).toHaveText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(key);
    expect(await send(server.url, key, 'PATCH', { title: 'From the program' })).toBe(200);
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(choice(page, 'Weekly report', 'Read and write')).toBeChecked();
  });
});

test('the address can be copied, also where the browser does not let a button do it', async ({
  page,
  context,
  server,
}) => {
  await page.goto('/settings/account');
  await page.getByRole('region', { name: 'Password' }).getByRole('link').click();
  await expect(page).toHaveURL('/tech/settings/ai');
  await visit(page, '/folders/fol_everything');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('ai access');
  await page.getByRole('option', { name: 'Open AI access' }).click();
  await expect(page).toHaveURL('/tech/settings/ai');

  const address = `${server.url}/mcp`;
  await expect(page.getByLabel('Address for AIs', { exact: true })).toHaveValue(address);
  await expect(page.getByLabel('Command for Copilot CLI', { exact: true })).toHaveValue(
    `copilot mcp add --transport http haostudy ${address}`,
  );
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('Not allowed'));
  });
  await page.getByRole('button', { name: 'Copy: Address for AIs' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'press Ctrl+C' })).toBeVisible();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.keyboard.press('Control+c');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);
});
