import type { Page } from '@playwright/test';
import { expect, panel, reload, test, visit, waitUntilSaved, workspaceLink } from './fixtures';
import { readStored } from './stored';

/** The two workspaces (docs/model.md). What is in them has scenarios of its own. */

const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('Tech and Life are one click apart, and have nothing of each other', async ({ page }) => {
  await visit(page, '/');
  for (const [name, path, count] of [
    ['Life', '/life', 0],
    ['Tech', '/tech', 1],
  ] as const) {
    await (await workspaceLink(page, name)).click();
    await expect(page).toHaveURL(new RegExp(path));
    await expect(page.getByRole('button', { name: `Workspace: ${name}` })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Cache', exact: true })).toHaveCount(count);
  }
});

test('a concept is made, opened at its addresses, deleted and restored in Tech only', async ({
  page,
  server,
}) => {
  await visit(page, '/tech');
  await page.keyboard.press('c');
  await page.keyboard.type('Bộ nhớ đệm 🚀');
  await page.keyboard.press('Enter');
  await expect(panel(page).getByLabel('Name')).toHaveText('Bộ nhớ đệm 🚀');
  await expect(page).toHaveURL(/\/tech.*\?peek=concept:cpt_/);
  await reload(page);
  await button(page, 'Open as full page').click();
  await expect(page).toHaveURL(/\/tech\/concepts\/cpt_[\w-]+$/);
  await expect(page).toHaveTitle('Bộ nhớ đệm 🚀 · Tech');
  const address = page.url();
  const id = address.split('/').at(-1)!;

  await page.goto(`/life/concepts/${id}`);
  await expect(page.getByText('This concept does not exist any more')).toBeVisible();

  expect((await readStored(server, 'concepts', id)).title).toBe('Bộ nhớ đệm 🚀');
  await server.request('DELETE', `/concepts/${id}`);
  await page.goto('/tech/trash');
  await expect(main(page).getByText('Bộ nhớ đệm 🚀')).toBeVisible();
  await button(page, 'Restore').click();
  await expect(main(page).getByText('Bộ nhớ đệm 🚀')).toHaveCount(0);
  await page.goto(address);
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveText('Bộ nhớ đệm 🚀');
  expect(await server.inLife.request('GET', '/concepts')).toMatchObject({ total: 0 });
});

test('every page has an address, and practice is only in Tech', async ({ page }) => {
  await visit(page, '/tech/practice');
  await expect(page.getByText('Nothing is being practiced')).toBeVisible();
  await visit(page, '/life/practice');
  await expect(page.getByText('There is no page at this address')).toBeVisible();
  await visit(page, '/tech/folders/fol_gone?view=tbv_1');
  await expect(page.getByText('This folder no longer exists')).toBeVisible();
  await visit(page, '/tech/concepts/cpt_cache?drawing=drw_gone');
  await expect(page.getByText('This drawing is no longer stored')).toBeVisible();
  await button(page, 'Done').click();
  await expect(page).toHaveURL('/tech/concepts/cpt_cache');
});

test('the settings have what there is, and a backup of Life brings back Life', async ({
  page,
  server: { inLife },
}) => {
  await inLife.request('POST', '/concepts', { title: 'Lãi kép' });
  await visit(page, '/life/settings/relationships');
  await expect(button(page, 'Actions for uses')).toBeVisible();
  await expect(button(page, 'Actions for asks about')).toHaveCount(0);

  await visit(page, '/life/settings/data');
  await expect(page.getByText(/^1 concept, 0 lines/)).toBeVisible();
  const started = page.waitForEvent('download');
  await button(page, 'Download').click();
  const backup = await started;
  expect(backup.suggestedFilename()).toMatch(/^haostudy-life-.*\.zip$/);
  await inLife.request('POST', '/concepts', { title: 'Written later' });
  await page.goto('/tech/settings/data');
  await page.getByLabel('Backup file').setInputFiles(await backup.path());
  await expect(page.getByText('This backup is from Life. Go there to restore it.')).toBeVisible();
  await page.goto('/life/settings/data');
  await expect(page.getByText(/^2 concepts, 0 lines/)).toBeVisible();
  await page.getByLabel('Backup file').setInputFiles(await backup.path());
  await button(page, 'Restore backup').click();
  await expect(page.getByText(/^1 concept, 0 lines/)).toBeVisible();
  await waitUntilSaved(page);
});
