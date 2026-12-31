import type { Locator, Page } from '@playwright/test';
import { drawBox } from './canvas';
import { expect, sidebar, test, visit, workspaceButton, workspaceLink } from './fixtures';

// Chrome reports an event listener inside of Excalidraw that it does not allow. It is harmless.
test.use({
  allowErrors: /unload is not allowed/,
  permissions: ['clipboard-read', 'clipboard-write'],
});

const EXAMPLE = '/wiki/articles/art_example_chat';
const inWiki = (page: Page) => sidebar(page).getByRole('link', { name: 'Wiki', exact: true });
/** Opens one from the table. */
async function open(page: Page, title: string): Promise<void> {
  await inWiki(page).click();
  await rows(page).getByRole('link', { name: title, exact: true }).click();
}
const button = (scope: Page | Locator, name: string | RegExp) =>
  scope.getByRole('button', { name, exact: typeof name === 'string' });
const surface = (page: Page) => page.getByRole('main').locator('canvas.interactive');
const bar = (page: Page) => page.getByRole('toolbar', { name: 'Link' });
const note = (page: Page) => page.getByRole('complementary', { name: 'Note' });
const text = (page: Page) => page.getByRole('main').locator('.bn-editor').first();
const diagrams = (page: Page) => text(page).locator('.doc-diagram');
const rows = (page: Page) => page.getByRole('grid', { name: 'Wikis' }).getByRole('row');

async function ready(page: Page): Promise<void> {
  await expect(surface(page)).toBeVisible();
  await expect(page.locator('.excalidraw .LoadingMessage')).toHaveCount(0);
}

async function newArticle(page: Page, title: string): Promise<void> {
  await inWiki(page).click();
  await button(page, 'New wiki').click();
  await page.getByRole('menuitem', { name: 'Blank wiki' }).click();
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(page).toHaveTitle(new RegExp(title));
}

async function newDiagram(page: Page): Promise<void> {
  await text(page).click();
  await page.keyboard.type('/diagram');
  await page
    .getByRole('option', { name: /Diagram/ })
    .first()
    .click();
  await ready(page);
  await expect(page.locator('.excalidraw-container')).toBeFocused();
}

/** The trial saves in the browser, a moment after the last change. */
async function reloadWiki(page: Page): Promise<void> {
  await page.keyboard.press('Control+s');
  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'saved');
  await page.reload();
}

test('the Wiki has pages, and each page views of its own', async ({ page }) => {
  await visit(page, '/wiki');
  await button(sidebar(page), 'New page in Wiki').click();
  await page.keyboard.type('Hệ thống 🚀');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/wiki\/articles\/pages\//);
  await expect(page.getByText('Nothing is on this page yet')).toBeVisible();
  // What is created on a page is on it.
  await button(page, 'New wiki').first().click();
  await page.getByRole('menuitem', { name: 'Blank wiki' }).click();
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await page.keyboard.type('Bộ nhớ đệm');
  await page.keyboard.press('Enter');
  await page
    .getByRole('navigation', { name: 'Place' })
    .getByRole('link', { name: 'Hệ thống 🚀' })
    .click();
  // With the row of titles.
  await expect(rows(page)).toHaveCount(2);

  await page.getByLabel('Filter wikis').fill('khong co');
  await button(page, 'Save current filters as a new view').click();
  await page.keyboard.type('Empty');
  await page.keyboard.press('Enter');
  const views = page.getByRole('tab');
  await expect(views).toHaveText(['All', 'Empty']);
  await reloadWiki(page);
  await expect(views).toHaveText(['All', 'Empty']);
  await expect(rows(page).getByRole('link', { name: 'Bộ nhớ đệm' })).toHaveCount(0);
  await views.first().click();
  await expect(rows(page).getByRole('link', { name: 'Bộ nhớ đệm' })).toBeVisible();

  // The main page has everything, and views of its own.
  await inWiki(page).click();
  await expect(views).toHaveText(['All']);
  await rows(page).getByRole('link', { name: 'Fan-out' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: /^Pages/ }).click();
  await page.getByRole('option', { name: 'Hệ thống 🚀' }).click();
  await page.keyboard.press('Escape');
  await sidebar(page).getByRole('link', { name: 'Hệ thống 🚀' }).click();
  await expect(rows(page)).toHaveCount(3);
  await page.keyboard.press('Control+z');
  await expect(rows(page)).toHaveCount(2);
});

test('the table is filtered by tags and dates, and keeps it', async ({ page }) => {
  await visit(page, '/wiki');
  await newArticle(page, 'Tagged');
  await button(page.getByRole('main'), 'Tags').click();
  await page.getByRole('combobox').fill('Lưu trữ');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.getByRole('main').getByText('Lưu trữ').click();
  await expect(page).toHaveURL(/\/wiki\/articles$/);
  const tagged = rows(page).getByRole('link', { name: 'Tagged' });
  await expect(rows(page)).toHaveCount(2);
  await reloadWiki(page);
  await expect(tagged).toBeVisible();

  await button(page, 'Filter by modified').click();
  await page.getByLabel('To', { exact: true }).fill('2020-01-01');
  await page.keyboard.press('Escape');
  await expect(tagged).toHaveCount(0);
});

test('what was written before the first diagram can still be undone after it', async ({ page }) => {
  await visit(page, '/wiki');
  await newArticle(page, 'Undo');
  await text(page).click();
  await page.keyboard.type('Before');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/diagram');
  await page
    .getByRole('option', { name: /Diagram/ })
    .first()
    .click();
  await ready(page);
  await button(page, 'Notes').click();
  await expect(diagrams(page)).toHaveCount(1);
  await text(page).getByText('Before').click();
  for (let step = 0; step < 6; step++) await page.keyboard.press('Control+z');
  await expect(diagrams(page)).toHaveCount(0);
  await expect(text(page)).not.toContainText('Before');
});

test('a box has a note; pasted elsewhere it gets its own, and none outside of the Wiki', async ({
  page,
}) => {
  await visit(page, '/wiki');
  await newArticle(page, 'First');
  await newDiagram(page);
  await drawBox(page, 1000, 'Hàng đợi 🐢');
  await button(bar(page), 'Add note').click();
  await note(page).locator('.bn-editor').click();
  await page.keyboard.type('Original');
  await button(page, 'Close note').click();
  await surface(page).click({ position: { x: 700, y: 500 } });
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');

  await newArticle(page, 'Second');
  await newDiagram(page);
  await surface(page).click({ position: { x: 500, y: 300 } });
  await page.keyboard.press('Control+v');
  await button(bar(page), 'Hàng đợi 🐢').click();
  await expect(note(page).locator('.bn-editor')).toContainText('Original');
  await note(page).locator('.bn-editor').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' changed');
  await reloadWiki(page);
  await expect(note(page).locator('.bn-editor')).toContainText('Original changed');

  await open(page, 'First');
  await button(page.getByRole('list', { name: 'Outline' }), /1 layer$/).click();
  await ready(page);
  await button(page, 'Diagram actions').click();
  await page.getByRole('menuitem', { name: /Notes/ }).hover();
  await page.getByRole('menuitem', { name: 'Hàng đợi 🐢' }).click();
  await expect(note(page).locator('.bn-editor')).toHaveText('Original');

  await page.goto('/boards');
  await page.getByRole('button', { name: 'New board' }).click();
  await page.getByRole('textbox', { name: 'Board name' }).fill('Main');
  await page.getByRole('radio', { name: 'Drawing' }).click();
  await page.getByRole('textbox', { name: 'Board name' }).press('Enter');
  await ready(page);
  await surface(page).click({ position: { x: 400, y: 400 } });
  await page.keyboard.press('Control+v');
  await expect(button(bar(page), 'Create concept')).toBeVisible();
  await expect(page.getByText('Pasted without its notes')).toBeVisible();
});

test('a pasted diagram is a copy, and undo takes it away at once', async ({ page }) => {
  await visit(page, EXAMPLE);
  await page.getByRole('radio', { name: 'Full notes' }).click();
  await page.getByRole('radio', { name: 'Edit' }).click();
  await text(page).click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  const ownIds = () =>
    diagrams(page).evaluateAll((all) => all.map((one) => one.getAttribute('data-diagram')));
  await expect(diagrams(page)).not.toHaveCount(0);
  const original = await ownIds();
  await newArticle(page, 'Copy');
  await text(page).click();
  await page.keyboard.press('Control+v');
  await expect(diagrams(page)).toHaveCount(original.length);
  await expect.poll(async () => (await ownIds()).some((id) => original.includes(id))).toBe(false);
  await page.keyboard.press('Control+z');
  await expect(diagrams(page)).toHaveCount(0);
});

test('the diagram can be pinned, focused and resized, and Alt+Left goes back', async ({ page }) => {
  await visit(page, EXAMPLE);
  await button(page, 'Open diagram').click();
  await ready(page);
  const divider = page.getByRole('separator', { name: 'Width of the text' });
  await divider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(divider).toHaveAttribute('aria-valuenow', '35');
  await page.reload();
  await expect(divider).toHaveAttribute('aria-valuenow', '35');
  await divider.dblclick();
  await expect(divider).toHaveAttribute('aria-valuenow', '33');

  await ready(page);
  await button(page, 'Full page').click();
  const wide = (await surface(page).boundingBox())!;
  expect(wide.x).toBe(0);
  await page.keyboard.press('Escape');
  await expect(button(page, 'Full page')).toBeVisible();

  await button(page, /^Pin/).click();
  const outline = page.getByRole('list', { name: 'Outline' });
  await outline.getByRole('button', { name: /Trade-offs/ }).click();
  await expect(surface(page)).toBeVisible();
  await expect(text(page)).toContainText('Trade-offs');
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(page).toHaveURL(/\?diagram=/);
  await expect(page).not.toHaveURL(/#/);
});

test('only the chosen section is shown, until everything is wanted again', async ({ page }) => {
  await visit(page, EXAMPLE);
  const main = page.getByRole('main');
  await button(page, 'Only this section').click();
  await expect(sidebar(page)).toHaveCount(0);
  const outline = page.getByRole('list', { name: 'Outline' });
  await outline.getByRole('button', { name: /^How does/ }).click();
  await expect(main.getByRole('heading', { name: /find the right server/ })).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Deep dives' })).toBeHidden();
  await expect(main.getByRole('heading', { name: /offline/ })).toBeHidden();
  // It is written where it is read, once that is wanted.
  await main.getByText(/one of many chat servers/).click();
  await page.keyboard.type('Quokka');
  await expect(main.getByText('Quokka')).toHaveCount(0);
  await page.getByRole('radio', { name: 'Edit' }).click();
  await main.getByText(/one of many chat servers/).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' Viết ở đây 🚀');
  await page.keyboard.press('Enter');
  for (let step = 0; step < 5; step++) await page.keyboard.press('ArrowDown');
  await page.keyboard.type('Below');
  await expect(main.getByText('Below', { exact: true })).toBeVisible();
  await outline.getByRole('button', { name: /^High-level/ }).click();
  await button(main.getByRole('group', { name: 'Layers' }), /Delivery/).click();
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(500);
  await page.reload();
  await expect(button(main.getByRole('group', { name: 'Layers' }), /Delivery/)).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(sidebar(page)).toHaveCount(0);
  await page.keyboard.press('Control+.');
  await expect(sidebar(page)).toBeVisible();
  await expect(main.locator('.bn-editor')).toContainText('Trade-offs');
  await expect(main.locator('.bn-editor')).toContainText('Viết ở đây 🚀');
  await expect(main.locator('.bn-editor')).toContainText('What happens to those who are offline?');
  await expect(main.locator('.bn-editor').getByText('High-level design')).toBeInViewport();
});

test('headings are changed in the outline, and it can be undone', async ({ page }) => {
  await visit(page, EXAMPLE);
  await page.getByRole('radio', { name: 'Edit' }).click();
  const outline = page.getByRole('list', { name: 'Outline' });
  const heading = (name: string) => outline.getByRole('button', { name, exact: true });
  await heading('Trade-offs').dblclick();
  await page.keyboard.type('7) Đánh đổi 🚀');
  await page.keyboard.press('Enter');
  await expect(text(page).getByRole('heading', { name: '7) Đánh đổi 🚀' })).toBeVisible();

  await heading('API').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'New section below' }).click();
  await page.keyboard.type('Limits');
  await page.keyboard.press('Enter');
  await expect(outline.getByRole('listitem').filter({ hasText: /^Limits$/ })).toHaveCount(1);

  await heading('Limits').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Add diagram' }).click();
  await ready(page);
  await expect(outline.getByRole('button', { name: /Limits.*1 layer/ })).toBeVisible();
  await button(page, 'Notes').click();

  await heading('API').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete section' }).click();
  await expect(heading('Sending')).toHaveCount(0);
  await button(page, 'Undo').click();
  await expect(heading('Sending')).toBeVisible();
  await reloadWiki(page);
  await expect(heading('7) Đánh đổi 🚀')).toBeVisible();
  await expect(heading('Sending')).toBeVisible();
});

test('a whole article becomes a template, and a template a whole article', async ({ page }) => {
  await visit(page, EXAMPLE);
  const templates = page.getByRole('region', { name: 'Templates' });
  const place = page.getByRole('navigation', { name: 'Place' });
  await button(page, 'Wiki actions').click();
  await page.getByRole('menuitem', { name: 'Save as template…' }).click();
  await expect(page.getByLabel('Name of the template')).toHaveValue('Design a chat app');
  await page.getByLabel('Name of the template').fill('Mẫu 🧩');
  await button(page, 'Save template').click();
  await templates.getByRole('link', { name: 'Mẫu 🧩' }).click();
  await expect(place).toContainText('Template');
  await expect(text(page)).toContainText('Store first, then deliver');

  await button(page, 'Use template').click();
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await page.keyboard.type('Second chat');
  await page.keyboard.press('Enter');
  await expect(place).not.toContainText('Template');
  await expect(text(page)).toContainText('Store first, then deliver');
  await expect(diagrams(page)).not.toHaveAttribute('data-diagram', 'dgm_example');
  // The notes of boxes are copies as well.
  await button(diagrams(page), 'Open diagram').click();
  await ready(page);
  await button(page, 'Diagram actions').click();
  await page.getByRole('menuitem', { name: /Notes/ }).hover();
  await page.getByRole('menuitem', { name: 'Chat server' }).click();
  await note(page).locator('.bn-editor').click();
  await page.keyboard.type('Changed here ');
  await reloadWiki(page);
  await expect(note(page)).toContainText('Changed here');
  await page.goto('/wiki/notes/not_example_server');
  await expect(note(page)).toBeVisible();
  await expect(note(page)).not.toContainText('Changed here');

  // Templates are not what he has written.
  await page.goto('/wiki/articles');
  await expect(rows(page).filter({ hasText: 'Second chat' })).toHaveCount(1);
  await expect(rows(page).filter({ hasText: 'Mẫu' })).toHaveCount(0);
});

test('an empty article can start with a template, and undo empties it', async ({ page }) => {
  await visit(page, '/wiki');
  await newArticle(page, 'Later');
  await page
    .getByRole('group', { name: 'Start with a template' })
    .getByText('System design')
    .click();
  await expect(text(page)).toContainText('Core entities');
  await expect(diagrams(page)).toHaveCount(1);
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Later');
  await button(page.getByRole('list', { name: 'Outline' }), 'API').click();
  await page.keyboard.press('Control+z');
  await expect(text(page)).not.toContainText('Core entities');
  await expect(page.getByRole('group', { name: 'Start with a template' })).toBeVisible();
  await page.keyboard.press('Control+Shift+z');
  await expect(text(page)).toContainText('Core entities');
});

test('the menu of the workspaces leads to Main and back', async ({ page }) => {
  await visit(page, '/');
  await expect(workspaceButton(page)).toHaveText('Main');
  await (await workspaceLink(page, 'Wiki')).click();
  await expect(inWiki(page)).toBeVisible();
  await expect(workspaceButton(page)).toHaveText('Wiki');
  await expect(sidebar(page).getByRole('link', { name: 'Knowledge' })).toHaveCount(0);
  await workspaceButton(page).focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('group', { name: 'Workspaces' });
  await expect(menu.getByRole('link', { name: 'Wiki' })).toHaveAttribute('aria-current', 'page');
  await menu.getByRole('link', { name: 'Draft' }).focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(sidebar(page).getByRole('link', { name: 'Knowledge' })).toBeVisible();
});
