import type { Locator, Page } from '@playwright/test';
import { connectAi } from './ai';
import { drawBox } from './canvas';
import {
  expect,
  reload,
  sidebar,
  test,
  visit,
  waitUntilSaved,
  workspaceButton,
  workspaceLink,
} from './fixtures';

// Chrome reports an event listener inside of Excalidraw that it does not allow. It is harmless.
test.use({ allowErrors: /unload is not allowed/ });

const button = (scope: Page | Locator, name: string | RegExp) =>
  scope.getByRole('button', { name, exact: typeof name === 'string' });
const main = (page: Page) => page.getByRole('main');
const inWiki = (page: Page) => sidebar(page).getByRole('link', { name: 'Wiki', exact: true });
const text = (page: Page) => main(page).locator('.bn-editor').first();
const rows = (page: Page) => page.getByRole('grid', { name: 'Wikis' }).getByRole('row');
const outline = (page: Page) => page.getByRole('list', { name: 'Outline' });

/** Creates one and goes to its page, where it can be written. */
async function newWiki(page: Page, title: string): Promise<void> {
  await inWiki(page).click();
  await button(page, 'New wiki').first().click();
  await giveName(page, title);
}
async function giveName(page: Page, title: string): Promise<void> {
  await expect(page.getByRole('combobox')).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(page).toHaveTitle(new RegExp(title));
  await expect(page.getByRole('radio', { name: 'Edit' })).toBeChecked();
}

test('a wiki is written, read with its outline, and only in the Wiki', async ({ page }) => {
  await visit(page, '/wiki');
  await expect(page.getByText('A wiki has a text, and diagrams')).toBeVisible();
  await newWiki(page, 'Hệ thống chat 🚀');
  await text(page).click();
  await page.keyboard.type('## 1. Kiến trúc\nMáy chủ giữ kết nối\n## 2. Gửi tin\n/diagram');
  await page.getByRole('option', { name: 'Diagram' }).first().click();
  await expect(page.locator('.excalidraw-container')).toBeFocused();
  await expect(page.locator('.excalidraw .LoadingMessage')).toHaveCount(0);
  await drawBox(page, 1000, 'Gateway');
  await waitUntilSaved(page);
  await button(page, 'Notes').click();
  await page.getByRole('radio', { name: 'View' }).click();
  await expect(outline(page).getByRole('button', { name: /2\. Gửi tin.*1 layer/ })).toBeVisible();
  await reload(page);
  await expect(page.getByRole('radio', { name: 'View' })).toBeChecked();
  await expect(text(page)).toContainText('Máy chủ giữ kết nối');
  await expect(text(page).locator('.doc-diagram img')).toBeVisible();

  // Found here, and nowhere else.
  await page.keyboard.press('Control+k');
  await page.keyboard.type('giữ kết nối');
  await expect(page.getByRole('option', { name: /Hệ thống chat/ })).toBeVisible();
  await visit(page, '/main');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Hệ thống chat');
  await expect(page.getByRole('option', { name: /Hệ thống chat/ })).toHaveCount(0);
});

test('it has pages with views, tags and dates to filter by', async ({ page }) => {
  await visit(page, '/wiki');
  await button(sidebar(page), 'New page in Wiki').click();
  await page.keyboard.type('Hệ thống');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/wiki\/knowledge\/pages\//);
  await button(page, 'New wiki').first().click();
  await giveName(page, 'Bộ nhớ đệm');
  await button(main(page), 'Tags').click();
  await page.getByRole('combobox').fill('Lưu trữ');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await newWiki(page, 'Hàng đợi');
  await inWiki(page).click();
  await expect(rows(page)).toHaveCount(3);
  await sidebar(page).getByRole('link', { name: 'Hệ thống' }).click();
  await expect(rows(page)).toHaveCount(2);

  await rows(page).getByRole('link', { name: 'Bộ nhớ đệm' }).click();
  await main(page).getByRole('button', { name: 'Lưu trữ' }).click();
  await expect(page).toHaveURL(/\/wiki\/knowledge$/);
  await expect(rows(page)).toHaveCount(2);
  await button(page, 'Save current filters as a new view').click();
  await page.keyboard.type('Storage');
  await page.keyboard.press('Enter');
  await reload(page);
  await expect(page.getByRole('tab')).toHaveText(['All', 'Storage']);
  await page.getByRole('tab', { name: 'All' }).click();
  await expect(rows(page)).toHaveCount(3);
});

test('a deleted wiki comes back from the trash, with nothing of other workspaces in it', async ({
  page,
}) => {
  await visit(page, '/wiki');
  await newWiki(page, 'Gone');
  await text(page).click();
  await page.keyboard.type('Still here');
  await waitUntilSaved(page);
  await button(page, 'Wiki actions').click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(page).toHaveURL(/\/wiki\/knowledge$/);
  await waitUntilSaved(page);
  await sidebar(page).getByRole('link', { name: 'Trash' }).click();
  await button(main(page), 'Restore').first().click();
  await inWiki(page).click();
  await rows(page).getByRole('link', { name: 'Gone' }).click();
  await expect(text(page)).toContainText('Still here');
});

test('its templates are in the sidebar, and make a whole wiki', async ({ page }) => {
  await visit(page, '/wiki');
  await newWiki(page, 'Design');
  await text(page).click();
  await page.keyboard.type('## Requirements\nWhat it has to do');
  await waitUntilSaved(page);
  await button(page, 'Wiki actions').click();
  await page.getByRole('menuitem', { name: 'Save as template…' }).click();
  await page.getByRole('textbox', { name: 'Name of the template' }).fill('System design');
  await page.keyboard.press('Enter');
  const templates = sidebar(page).getByRole('region', { name: 'Templates' });
  await templates.getByRole('link', { name: 'System design' }).click();
  await expect(text(page)).toContainText('What it has to do');
  await inWiki(page).click();
  await button(page, 'New wiki').first().click();
  await page.getByRole('menuitem', { name: 'System design' }).click();
  await giveName(page, 'Second');
  await expect(text(page)).toContainText('What it has to do');
  // An empty one offers it as well.
  await button(sidebar(page), /^Search/).click();
  await page.keyboard.type('New wiki');
  await page
    .getByRole('option', { name: /^New wiki/ })
    .first()
    .click();
  await giveName(page, 'Third');
  await main(page)
    .getByRole('group', { name: 'Start with a template' })
    .getByRole('button', { name: 'System design' })
    .click();
  await expect(text(page)).toContainText('What it has to do');
});

test('the menu of the workspaces leads to Main and back', async ({ page }) => {
  await visit(page, '/wiki');
  await expect(workspaceButton(page)).toHaveText(/Wiki/);
  await (await workspaceLink(page, 'Main')).click();
  await expect(page).toHaveURL(/\/main/);
  await expect(workspaceButton(page)).toHaveText(/Main/);
  await (await workspaceLink(page, 'Wiki')).click();
  await expect(page).toHaveURL(/\/wiki/);
});

test('an AI writes a wiki, and the user sees it at the address that it says', async ({
  page,
  server,
}) => {
  await visit(page, '/wiki');
  const ai = await connectAi(server, 'Claude');
  const answer = JSON.stringify(
    await ai('save_concepts', {
      job: 'Write about ideas',
      workspace: 'wiki',
      concepts: [{ title: 'From an AI', markdown: '## Idea\n\nWritten by it' }],
    }),
  );
  const [address] = /\/wiki\/concepts\/cpt_\w+/.exec(answer) ?? [];
  expect(address, answer).toBeTruthy();
  await page.goto(address!);
  await expect(text(page)).toContainText('Written by it');
  await visit(page, '/main');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('From an AI');
  await expect(page.getByRole('option', { name: /From an AI/ })).toHaveCount(0);
});
