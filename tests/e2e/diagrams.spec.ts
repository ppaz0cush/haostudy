import type { Locator, Page } from '@playwright/test';
import { drawBox } from './canvas';
import { expect, reload, sidebar, test, visit, waitUntilSaved } from './fixtures';

// Chrome reports an event listener inside of Excalidraw that it does not allow. It is harmless.
test.use({
  allowErrors: /unload is not allowed|ERR_INTERNET_DISCONNECTED/,
  permissions: ['clipboard-read', 'clipboard-write'],
});

const button = (scope: Page | Locator, name: string | RegExp) =>
  scope.getByRole('button', { name, exact: typeof name === 'string' });
const main = (page: Page) => page.getByRole('main');
const surface = (page: Page | Locator) => page.locator('canvas.interactive');
const bar = (page: Page) => page.getByRole('toolbar', { name: 'Link' });
const note = (page: Page) => page.getByRole('complementary', { name: 'Note' });
const text = (page: Page) => main(page).locator('.bn-editor').first();
const diagrams = (page: Page) => text(page).locator('.doc-diagram');
const outline = (page: Page) => page.getByRole('list', { name: 'Outline' });

/** In the message about something that was just done. */
const undoOf = (page: Page, message: string) => {
  const undo = page.locator('button', { hasText: 'Undo' });
  return page
    .locator('div', { has: page.getByText(message) })
    .filter({ has: undo })
    .last()
    .locator(undo);
};

async function ready(page: Page | Locator): Promise<void> {
  await expect(surface(page)).toBeVisible();
  await expect(page.locator('.excalidraw .LoadingMessage')).toHaveCount(0);
}

/** A concept without a text, on its page. */
async function newConcept(page: Page, title: string): Promise<void> {
  await visit(page, '/knowledge');
  await page.keyboard.press('c');
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Open as full page' }).click();
  await expect(page).toHaveURL(/\/concepts\//);
  await expect(text(page)).toBeVisible();
}

async function newDiagram(page: Page): Promise<void> {
  await text(page).click();
  await page.keyboard.type('/diagram');
  await page.getByRole('option', { name: 'Diagram' }).first().click();
  await ready(main(page));
  await expect(page.locator('.excalidraw-container')).toBeFocused();
}

test('a diagram has layers and notes, beside the text and after a reload', async ({ page }) => {
  await newConcept(page, 'Hệ thống chat');
  await text(page).click();
  await page.keyboard.type('## Kiến trúc 🏛️');
  await page.keyboard.press('Enter');
  await newDiagram(page);
  await drawBox(page, 900, 'Gateway');
  await button(bar(page), 'Add note').click();
  await expect(note(page).getByRole('textbox', { name: 'Title of the note' })).toHaveValue(
    'Gateway',
  );
  await note(page).locator('.bn-editor').click();
  await page.keyboard.type('Giữ kết nối 🚀');
  await button(page, 'New layer').click();
  await page.keyboard.type('Delivery');
  await page.keyboard.press('Enter');
  await reload(page);

  await ready(main(page));
  const layers = main(page).getByRole('group', { name: 'Layers' }).last();
  await expect(button(layers, /^2\s*Delivery$/)).toHaveAttribute('aria-current', 'true');
  await button(page, 'Diagram actions').click();
  await page.getByRole('menuitem', { name: 'Notes of boxes' }).hover();
  await page.getByRole('menuitem', { name: 'Gateway' }).click();
  await expect(note(page).locator('.bn-editor')).toHaveText('Giữ kết nối 🚀');

  await button(page, 'Close diagram').click();
  await expect(diagrams(page)).toHaveCount(1);
  await expect(diagrams(page)).toContainText('Kiến trúc 🏛️');
  await expect(diagrams(page)).toContainText('2 layers');

  // What stands in a note is found, and leads to it.
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Giữ kết nối');
  await page
    .getByRole('option', { name: /Giữ kết nối/ })
    .first()
    .click();
  await expect(page.getByText('Giữ kết nối 🚀').last()).toBeVisible();
});

test('it opens on top of the page where nothing is beside the text', async ({ page }) => {
  await newConcept(page, 'Panel');
  await newDiagram(page);
  await waitUntilSaved(page);
  await visit(page, '/knowledge');
  await page.getByLabel('Filter concepts').fill('Panel');
  await main(page).getByRole('link', { name: 'Panel', exact: true }).click();
  const panel = page.getByRole('complementary', { name: 'Concept' });
  await button(panel, 'Open diagram').click();
  const dialog = page.getByRole('dialog', { name: 'Diagram' });
  await ready(dialog);
  await button(dialog, 'New layer').click();
  await page.keyboard.type('Second');
  await page.keyboard.press('Enter');
  await button(dialog, 'Done').click();
  await expect(dialog).toHaveCount(0);
  await expect(panel.locator('.doc-diagram')).toContainText('2 layers');
  // Going back closes it, and stays on the page.
  await button(panel, 'Open diagram').click();
  await ready(dialog);
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(panel).toBeVisible();
});

test('pasted boxes bring a note of their own, and a pasted diagram is a copy', async ({ page }) => {
  await newConcept(page, 'First');
  await newDiagram(page);
  await drawBox(page, 1000, 'Queue 🐢');
  await button(bar(page), 'Add note').click();
  await note(page).locator('.bn-editor').click();
  await page.keyboard.type('Original');
  await button(page, 'Close note').click();
  await surface(page).click({ position: { x: 500, y: 600 } });
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  await waitUntilSaved(page);
  const first = page.url();

  await newConcept(page, 'Second');
  await newDiagram(page);
  await surface(page).click({ position: { x: 500, y: 300 } });
  await page.keyboard.press('Control+v');
  await button(bar(page), 'Queue 🐢').click();
  await expect(note(page).locator('.bn-editor')).toHaveText('Original');
  await note(page).locator('.bn-editor').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' changed');
  await reload(page);
  await expect(note(page).locator('.bn-editor')).toHaveText('Original changed');
  await button(page, 'Close diagram').click();
  const second = await diagrams(page).getAttribute('data-diagram');
  await text(page).click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');

  await page.goto(first);
  await ready(main(page));
  await expect(note(page)).toHaveCount(0);
  await button(page, 'Diagram actions').click();
  await page.getByRole('menuitem', { name: 'Notes of boxes' }).hover();
  await page.getByRole('menuitem', { name: 'Queue 🐢' }).click();
  await expect(note(page).locator('.bn-editor')).toHaveText('Original');

  await newConcept(page, 'Third');
  await text(page).click();
  // Twice, before the first one has arrived.
  await page.keyboard.press('Control+v');
  await page.keyboard.press('Control+v');
  await expect(diagrams(page)).toHaveCount(2);
  const ids = await diagrams(page).evaluateAll((all) =>
    all.map((one) => one.getAttribute('data-diagram')),
  );
  expect(new Set([...ids, second]).size).toBe(3);
  await page.keyboard.press('Control+z');
  await expect(diagrams(page)).toHaveCount(0);
  await page.keyboard.press('Control+y');
  await expect(diagrams(page)).toHaveCount(2);
  await button(page, 'Open diagram').first().click();
  await ready(main(page));
  await button(page, 'Diagram actions').click();
  await page.getByRole('menuitem', { name: 'Notes of boxes' }).hover();
  await page.getByRole('menuitem', { name: 'Queue 🐢' }).click();
  await expect(note(page).locator('.bn-editor')).toHaveText('Original changed');
  await button(page, 'Close diagram').click();
  await text(page).click();
  await page.keyboard.press('Control+z');
  await expect(diagrams(page)).toHaveCount(0);
});

test('two tabs write in two notes and the text, and nothing is lost', async ({ page, context }) => {
  await newConcept(page, 'Together');
  await newDiagram(page);
  await drawBox(page, 900, 'One');
  await button(bar(page), 'Add note').click();
  await button(page, 'Close note').click();
  await expect(note(page)).toHaveCount(0);
  await expect.poll(async () => (await surface(page).boundingBox())!.width).toBeGreaterThan(700);
  await drawBox(page, 1200, 'Two');
  await button(bar(page), 'Add note').click();
  await waitUntilSaved(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(note(other).locator('.bn-editor')).toBeVisible();
  await context.setOffline(true);
  await note(other).locator('.bn-editor').click();
  await other.keyboard.type('From the other tab');
  await button(page, 'Diagram actions').click();
  await page.getByRole('menuitem', { name: 'Notes of boxes' }).hover();
  await page.getByRole('menuitem', { name: 'One' }).click();
  await note(page).locator('.bn-editor').click();
  await page.keyboard.type('From this tab');
  await text(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('Above all');
  await page.waitForTimeout(1500);
  await context.setOffline(false);
  await waitUntilSaved(other);
  await waitUntilSaved(page);
  await page.reload();
  await ready(main(page));
  await expect(text(page)).toContainText('Above all');
  for (const [name, words] of [
    ['One', 'From this tab'],
    ['Two', 'From the other tab'],
  ] as const) {
    await button(page, 'Diagram actions').click();
    await page.getByRole('menuitem', { name: 'Notes of boxes' }).hover();
    await page.getByRole('menuitem', { name }).click();
    await expect(note(page).locator('.bn-editor')).toHaveText(words);
  }
  await expect(diagrams(page)).toHaveCount(1);
});

test('who writes in a note while the drawing is still loading goes on there', async ({ page }) => {
  await newConcept(page, 'Slow');
  await newDiagram(page);
  await drawBox(page, 900, 'Queue');
  await button(bar(page), 'Add note').click();
  await waitUntilSaved(page);
  const drawing = Promise.withResolvers<void>();
  await page.route('**/records/drawings/*', async (route) => {
    await drawing.promise;
    await route.continue();
  });
  await page.reload();
  const writing = note(page).locator('.bn-editor');
  await writing.click();
  await page.keyboard.type('Viết ngay');
  drawing.resolve();
  await ready(main(page));
  await expect(main(page).getByTitle(/^Rectangle/)).toBeVisible();
  await expect(writing).toBeFocused();
  await page.keyboard.type(' và viết tiếp');
  await reload(page);
  await expect(writing).toHaveText('Viết ngay và viết tiếp');
});

test('headings are changed in the outline, and it can be undone', async ({ page }) => {
  await newConcept(page, 'Outline');
  await page.getByRole('radio', { name: 'Outline' }).click();
  for (const name of ['API', 'Trade-offs']) {
    await button(main(page), 'New section').click();
    await page.keyboard.type(name);
    await page.keyboard.press('Enter');
  }
  const heading = (name: string) => button(outline(page), name);
  await heading('Trade-offs').dblclick();
  await page.keyboard.type('7) Đánh đổi 🚀');
  await page.keyboard.press('Enter');
  await expect(text(page).getByRole('heading', { name: '7) Đánh đổi 🚀' })).toBeVisible();
  await heading('API').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Add diagram' }).click();
  await ready(main(page));
  await expect(outline(page).getByRole('button', { name: /API.*1 layer/ })).toBeVisible();
  await button(page, 'Notes').click();
  await heading('API').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete section' }).click();
  await expect(diagrams(page)).toHaveCount(0);
  await undoOf(page, 'Deleted “API” with its text').click();
  await expect(diagrams(page)).toHaveCount(1);
  await heading('7) Đánh đổi 🚀').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move up' }).click();
  await expect(outline(page).getByRole('listitem').first()).toHaveText(/Đánh đổi/);
  await reload(page);
  await expect(outline(page).getByRole('listitem').first()).toHaveText(/Đánh đổi/);
  await expect(diagrams(page)).toHaveCount(1);
});

test('only the chosen section is shown and written, and the text can be read without changing it', async ({
  page,
}) => {
  await newConcept(page, 'Sections');
  await text(page).click();
  await page.keyboard.type('## One\nFirst words\n## Two\nSecond words');
  await button(page, 'Only this section').click();
  await expect(sidebar(page)).toHaveCount(0);
  await button(outline(page), 'Two').click();
  await expect(text(page).getByText('Second words')).toBeVisible();
  await expect(text(page).getByText('First words')).toBeHidden();
  await page.getByRole('radio', { name: 'View' }).click();
  await text(page).getByText('Second words').click();
  await page.keyboard.type('Quokka');
  await expect(text(page)).not.toContainText('Quokka');
  await page.getByRole('radio', { name: 'Edit' }).click();
  await text(page).getByText('Second words').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' and more');
  await page.keyboard.press('Control+.');
  await expect(sidebar(page)).toBeVisible();
  await reload(page);
  await expect(text(page)).toContainText('First words');
  await expect(text(page)).toContainText('Second words and more');
});

test('a whole concept becomes a template with its diagrams and topics', async ({ page }) => {
  await newConcept(page, 'Design');
  await main(page).getByRole('button', { name: 'Topics' }).click();
  await page.getByRole('combobox').fill('Thiết kế');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await newDiagram(page);
  await button(page, 'Close diagram').click();
  await button(page, 'Concept actions').click();
  await page.getByRole('menuitem', { name: 'Save as template…' }).click();
  await expect(page.getByRole('textbox', { name: 'Name of the template' })).toHaveValue('Design');
  await page.keyboard.type('System design');
  await page.keyboard.press('Enter');
  await button(page, 'Open').click();
  await expect(page).toHaveURL(/\/templates\/tpl_/);
  await expect(diagrams(page)).toHaveCount(1);
  await expect(main(page).getByText('Thiết kế')).toBeVisible();
  await button(page, 'Use template').click();
  await page.keyboard.type('Built from it');
  await page.keyboard.press('Enter');
  const panel = page.getByRole('complementary', { name: 'Concept' });
  await expect(panel.locator('.doc-diagram')).toHaveCount(1);
  await expect(panel.getByText('Thiết kế')).toBeVisible();
  await undoOf(page, 'Created “Built from it”').click();
  await expect(panel).toContainText('no longer exists');
});

test('a box leads to a heading, and the diagram stays beside the text', async ({ page }) => {
  await newConcept(page, 'Leading');
  await text(page).click();
  await page.keyboard.type('## Trade-offs\nWhat it costs\n');
  await newDiagram(page);
  await drawBox(page, 900, 'Cost');
  await button(bar(page), 'Link to…').click();
  await page.getByRole('option', { name: /Trade-offs/ }).click();
  await button(bar(page), 'Trade-offs').click();
  await expect(page).toHaveURL(/\?beside=.*#/);
  await expect(surface(page)).toBeVisible();
  await expect(text(page).getByRole('heading', { name: 'Trade-offs' })).toBeInViewport();
  await reload(page);
  await expect(surface(page)).toBeVisible();
  await button(page, 'Close diagram').click();
  await expect(surface(page)).toHaveCount(0);
});

test('a section with a diagram that is pasted twice has nothing to do with the original', async ({
  page,
}) => {
  await newConcept(page, 'Twice');
  await text(page).click();
  await page.keyboard.type('## Part\nWords\n');
  await newDiagram(page);
  await button(page, 'Close diagram').click();
  await text(page).getByText('Words').click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Control+v');
  await page.keyboard.press('Control+v');
  await expect(diagrams(page)).toHaveCount(3);
  const ids = await text(page)
    .locator('.bn-block-outer')
    .evaluateAll((all) => all.map((one) => one.getAttribute('data-id')));
  expect(new Set(ids).size).toBe(ids.length);
  const original = ids[0];
  await page.getByRole('radio', { name: 'Outline' }).click();
  await button(outline(page), 'Part').last().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete section' }).click();
  await expect(diagrams(page)).toHaveCount(2);
  await expect(text(page).locator(`.bn-block-outer[data-id="${original}"]`)).toHaveCount(1);
});
