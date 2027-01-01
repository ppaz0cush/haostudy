import type { Page } from '@playwright/test';
import { expect, reload, sidebar, test, visit, waitUntilSaved, workspaceLink } from './fixtures';
import { createElsewhere, newConcept, readStored } from './stored';

/** The frame of the new workspaces (docs/redesign). What is in it has scenarios of its own. */

const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const panel = (page: Page) => page.getByRole('complementary', { name: 'Concept' });

test('Main leads to Tech and Life, which begin empty and have nothing of each other', async ({
  page,
}) => {
  await visit(page, '/');
  for (const [name, path] of [
    ['Tech', '/tech'],
    ['Life', '/life'],
  ] as const) {
    await (await workspaceLink(page, name)).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole('button', { name: `Workspace: ${name}` })).toBeVisible();
    await expect(page).toHaveTitle(`Everything · ${name}`);
    await expect(main(page).getByRole('heading', { name: 'Everything' })).toBeVisible();
    await expect(main(page).getByText('0 concepts')).toBeVisible();
    // What only the other workspaces have.
    for (const old of ['Knowledge', 'Questions', 'Boards', 'Revision']) {
      await expect(sidebar(page).getByRole('link', { name: old })).toHaveCount(0);
    }
  }
  await (await workspaceLink(page, 'Main')).click();
  await expect(page).toHaveURL('/main/knowledge');
});

test('a concept is made, opened at its addresses, deleted and restored in Tech only', async ({
  page,
  server: { inTech, inLife },
}) => {
  await visit(page, '/tech');
  await page.keyboard.press('c');
  await page.keyboard.type('Bộ nhớ đệm 🚀');
  await page.keyboard.press('Enter');
  await expect(panel(page).getByRole('heading', { name: 'Bộ nhớ đệm 🚀' })).toBeVisible();
  await expect(page).toHaveURL(/\/tech\/?\?peek=concept:cpt_/);
  // Beside the panel, there is no room to see it.
  await expect(main(page).getByText('1 concept', { exact: true })).toBeAttached();
  await reload(page);
  await button(page, 'Open as full page').click();
  await expect(page).toHaveURL(/\/tech\/concepts\/cpt_[\w-]+$/);
  await expect(page).toHaveTitle('Bộ nhớ đệm 🚀 · Tech');
  const address = page.url();
  const id = address.split('/').at(-1)!;

  // Texts from before have the address of the question, board or template that it was.
  for (const old of ['questions', 'boards', 'templates']) {
    await page.goto(`/tech/${old}/${id}#blk_1`);
    await expect(page).toHaveURL(`${address}#blk_1`);
  }
  await page.goto(`/life/concepts/${id}`);
  await expect(page.getByText('This concept does not exist')).toBeVisible();

  expect((await readStored(inTech, 'concepts', id)).title).toBe('Bộ nhớ đệm 🚀');
  await inTech.request('DELETE', `/concepts/${id}`);
  await page.goto('/tech/trash');
  await expect(main(page).getByText('Bộ nhớ đệm 🚀')).toBeVisible();
  await button(page, 'Restore').click();
  await expect(main(page).getByText('Bộ nhớ đệm 🚀')).toHaveCount(0);
  await page.goto(address);
  await expect(page.getByRole('heading', { name: 'Bộ nhớ đệm 🚀' })).toBeVisible();
  expect(await inLife.request('GET', '/concepts')).toMatchObject({ total: 0 });
});

test('every page of the new workspaces has an address, and practice is only in Tech', async ({
  page,
  server: { inTech },
}) => {
  await createElsewhere(inTech, 'concepts', newConcept('redis', 'Redis'));
  await visit(page, '/tech/practice');
  await expect(page.getByText('Nothing is being practiced')).toBeVisible();
  await visit(page, '/life/practice');
  await expect(page.getByText('There is no page at this address')).toBeVisible();
  await page.getByRole('link', { name: 'Show everything' }).click();
  await expect(page).toHaveURL('/life');

  await visit(page, '/tech/folders/fol_1?view=tbv_1');
  await expect(page.getByText('This folder does not exist')).toBeVisible();
  await visit(page, '/tech/explore/cpt_redis');
  await expect(page.locator('.react-flow__node')).toHaveText(/Redis/);

  await visit(page, '/tech/concepts/cpt_redis?drawing=drw_1');
  await expect(page.getByText('The drawing drw_1 opens here')).toBeVisible();
  await button(page, 'Done').click();
  await expect(page).toHaveURL('/tech/concepts/cpt_redis');
});

test('the settings have what there is, and a backup of Life brings back Life', async ({
  page,
  server: { inLife },
}) => {
  await createElsewhere(inLife, 'concepts', newConcept('interest', 'Lãi kép'));
  await visit(page, '/life/settings/relationships');
  await expect(page.getByRole('navigation', { name: 'Settings' })).not.toContainText('Templates');
  await expect(main(page).getByText('uses', { exact: true })).toBeVisible();
  await expect(main(page).getByText('asks about')).toHaveCount(0);
  await expect(main(page).getByText('Shared by Main and Draft')).toHaveCount(0);

  await visit(page, '/life/settings/data');
  await expect(page.getByText('1 concept, 0 connections', { exact: true })).toBeVisible();
  const started = page.waitForEvent('download');
  await button(page, 'Download').click();
  const backup = await started;
  expect(backup.suggestedFilename()).toMatch(/^haostudy-life-.*\.zip$/);
  await createElsewhere(inLife, 'concepts', newConcept('later', 'Written later'));
  await page.goto('/tech/settings/data');
  await page.getByLabel('Backup file').setInputFiles(await backup.path());
  await expect(page.getByText('This backup is from Life. Go there to restore it.')).toBeVisible();
  await page.goto('/life/settings/data');
  await expect(page.getByText('2 concepts, 0 connections', { exact: true })).toBeVisible();
  await page.getByLabel('Backup file').setInputFiles(await backup.path());
  await button(page, 'Restore backup').click();
  await expect(page.getByText('1 concept, 0 connections', { exact: true })).toBeVisible();
  await waitUntilSaved(page);
});
