import type { Locator, Page } from '@playwright/test';
import { drawBox } from './canvas';
import { centerOf, expect, sidebar, test, visit } from './fixtures';

// Chrome reports an event listener inside of Excalidraw that it does not allow. It is harmless.
test.use({
  allowErrors: /unload is not allowed/,
  permissions: ['clipboard-read', 'clipboard-write'],
});

const EXAMPLE = '/wiki/articles/art_example_chat';
const tree = (page: Page) => page.getByRole('region', { name: 'Articles' });
const inTree = (page: Page, title: string) =>
  tree(page).getByRole('link', { name: title, exact: true });
const button = (scope: Page | Locator, name: string | RegExp) =>
  scope.getByRole('button', { name, exact: typeof name === 'string' });
const surface = (page: Page) => page.getByRole('main').locator('canvas.interactive');
const bar = (page: Page) => page.getByRole('toolbar', { name: 'Link' });
const note = (page: Page) => page.getByRole('complementary', { name: 'Note' });
const text = (page: Page) => page.getByRole('main').locator('.bn-editor').first();
const diagrams = (page: Page) => text(page).locator('.doc-diagram');
const rows = (page: Page) => page.getByRole('grid', { name: 'Articles' }).getByRole('row');

async function ready(page: Page): Promise<void> {
  await expect(surface(page)).toBeVisible();
  await expect(page.locator('.excalidraw .LoadingMessage')).toHaveCount(0);
}

async function newArticle(page: Page, title: string): Promise<void> {
  await button(tree(page), 'New article').click();
  await page.getByRole('menuitem', { name: 'Blank article' }).click();
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(inTree(page, title)).toBeVisible();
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

async function dragTo(page: Page, from: Locator, to: Locator, part: number): Promise<void> {
  const start = await centerOf(from);
  const box = (await to.boundingBox())!;
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 5, start.y + 5, { steps: 3 });
  await page.mouse.move(box.x + 40, box.y + box.height * part, { steps: 8 });
  await page.mouse.up();
}

test('articles are sorted into each other, and come back after a delete', async ({ page }) => {
  await visit(page, '/wiki');
  await newArticle(page, 'Hệ thống 🚀');
  await newArticle(page, 'Bộ nhớ đệm');
  await dragTo(page, inTree(page, 'Bộ nhớ đệm'), inTree(page, 'Hệ thống 🚀'), 0.5);
  const fold = button(tree(page), 'Articles in Hệ thống 🚀');
  await expect(fold).toBeVisible();
  // Not into itself.
  await dragTo(page, inTree(page, 'Hệ thống 🚀'), inTree(page, 'Bộ nhớ đệm'), 0.5);
  await expect(fold).toBeVisible();

  await reloadWiki(page);
  await expect(fold).toBeVisible();
  await inTree(page, 'Hệ thống 🚀').click({ button: 'right' });
  await page.getByRole('menuitem', { name: /^Delete/ }).click();
  await button(page.getByRole('dialog'), 'Delete').click();
  await expect(inTree(page, 'Hệ thống 🚀')).toHaveCount(0);
  await expect(inTree(page, 'Bộ nhớ đệm')).toHaveCount(0);
  await button(page, 'Undo').click();
  await expect(fold).toBeVisible();
});

test('the list is filtered by tags and dates, and keeps it', async ({ page }) => {
  await visit(page, '/wiki');
  await newArticle(page, 'Tagged');
  await button(page.getByRole('main'), 'Tags').click();
  await page.getByRole('combobox').fill('Lưu trữ');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.getByRole('main').getByText('Lưu trữ').click();
  await expect(page).toHaveURL(/\/wiki\/articles$/);
  // With the row of titles.
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).getByRole('gridcell', { name: 'Tagged' })).toHaveCount(1);
  await reloadWiki(page);
  await expect(rows(page).getByRole('gridcell', { name: 'Tagged' })).toHaveCount(1);

  await button(page, 'Filter by modified').click();
  await page.getByLabel('To', { exact: true }).fill('2020-01-01');
  await page.keyboard.press('Escape');
  await expect(rows(page).getByRole('gridcell', { name: 'Tagged' })).toHaveCount(0);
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

  await inTree(page, 'First').click();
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
  await button(page, 'Article actions').click();
  await page.getByRole('menuitem', { name: 'Save as template…' }).click();
  await expect(page.getByLabel('Name of the template')).toHaveValue('Design a chat app');
  await page.getByLabel('Name of the template').fill('Mẫu 🧩');
  await expect(page.getByText('With the 2 articles inside')).toBeVisible();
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
  // Links lead to the articles in the copy.
  await text(page).getByRole('link', { name: 'Fan-out' }).click();
  await expect(place).toContainText('Second chat');
  await page.keyboard.press('Alt+ArrowLeft');
  // So do the notes of boxes.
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

test('Main has no articles, and the Wiki nothing of Main', async ({ page }) => {
  await visit(page, '/');
  await expect(tree(page)).toHaveCount(0);
  const switcher = page.getByRole('group', { name: 'Workspace' });
  await switcher.getByRole('link', { name: 'Wiki' }).click();
  await expect(tree(page)).toBeVisible();
  await expect(sidebar(page).getByRole('link', { name: 'Knowledge' })).toHaveCount(0);
  await switcher.getByRole('link', { name: 'Main' }).click();
  await expect(sidebar(page).getByRole('link', { name: 'Knowledge' })).toBeVisible();
});
