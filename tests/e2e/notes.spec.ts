import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { pageEditor } from './editors';
import { expect, reload, test, waitUntilSaved } from './fixtures';
import type { TestServer } from './server';

/** Long notes: boxes for hints, folded parts, the headings at the side, and pages that come from elsewhere. */

const EXAMPLES = 'src/features/documents/pasted-examples';

async function writeConcept(server: TestServer, markdown = ''): Promise<string> {
  const { id } = await server.request<{ id: string }>('POST', '/concepts', {
    title: 'Selling tickets',
    ...(markdown && { document: { markdown } }),
  });
  return id;
}

async function readMarkdown(server: TestServer, ownerId: string): Promise<string> {
  const path = `/documents/${ownerId}?format=markdown`;
  return (await server.request<{ markdown: string }>('GET', path)).markdown;
}

async function open(page: Page, id: string): Promise<Locator> {
  await page.goto(`/concepts/${id}`);
  const editor = pageEditor(page);
  await editor.click();
  return editor;
}

/** Chooses in the toolbar what the selected lines should be. */
async function turnInto(page: Page, name: string): Promise<void> {
  await page.locator('.bn-formatting-toolbar').getByRole('combobox').click();
  await page.getByRole('option', { name, exact: true }).click();
}

const boxes = (editor: Locator) => editor.locator('.doc-callout');

test('a box is found as "hint", holds several lines, and changes its kind', async ({
  page,
  server,
}) => {
  const id = await writeConcept(server);
  const editor = await open(page, id);
  await page.keyboard.type('/hint');
  await expect(page.getByRole('option').first()).toContainText('Callout');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Name the time limit');
  await page.keyboard.press('Enter');
  await page.keyboard.type('- Ten minutes');
  // Once out of the list, once out of the box.
  for (let i = 0; i < 3; i++) await page.keyboard.press('Enter');
  await page.keyboard.type('After the box');
  await expect(boxes(editor)).toHaveCount(1);
  await expect(boxes(editor)).toContainText('Ten minutes');
  await expect(boxes(editor)).not.toContainText('After the box');

  await editor.getByRole('button', { name: 'Note. Change the kind' }).click();
  await page.getByRole('menuitem', { name: /Warning/ }).click();
  await reload(page);
  await expect(editor.getByRole('button', { name: 'Warning. Change the kind' })).toBeVisible();
  expect(await readMarkdown(server, id)).toBe(
    '> [!WARNING]\n> Name the time limit\n>\n> - Ten minutes\n\nAfter the box\n',
  );
});

test('the menu for blocks leaves alone a "/" that belongs to a text', async ({ page, server }) => {
  const id = await writeConcept(server);
  await open(page, id);
  await page.keyboard.type('Read and/or');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await page.keyboard.type('See /xyz');
  await expect(page.getByText('No block with this name')).toBeVisible();
  await page.keyboard.press('Enter');
  // Design problems are full of these.
  await page.keyboard.type('DELETE /table');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await page.keyboard.type('/todo');
  await expect(page.getByRole('option').first()).toContainText('To-do list');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Buy');
  await waitUntilSaved(page);
  expect(await readMarkdown(server, id)).toBe(
    'Read and/or\n\nSee /xyz\n\nDELETE /table\n\n- [ ] Buy\n',
  );
});

test('several lines become one box, and text again', async ({ page, server }) => {
  const markdown = 'One\n\nTwo\n\nThree\n';
  const id = await writeConcept(server, markdown);
  const editor = await open(page, id);
  const selectAll = async () => {
    await editor.getByText('One').click();
    await page.keyboard.press('Home');
    await page.keyboard.press('Control+Shift+End');
  };
  await selectAll();
  await turnInto(page, 'Callout');
  await expect(boxes(editor)).toHaveCount(1);
  await expect(boxes(editor)).toContainText('Three');
  await editor.getByText('One').dblclick();
  await turnInto(page, 'Text');
  await expect(boxes(editor)).toHaveCount(0);
  await waitUntilSaved(page);
  expect(await readMarkdown(server, id)).toBe(markdown);
});

test('a heading folds everything below it, and stays as it was left', async ({ page, server }) => {
  const id = await writeConcept(server, '## Great\n\nA queue in front.\n\n## Next\n\nVisible.\n');
  const editor = await open(page, id);
  await editor.getByText('Great').dblclick();
  await turnInto(page, 'Toggle heading 2');
  // Nothing disappears by turning it into something else.
  await expect(editor.getByText('A queue in front.')).toBeVisible();
  await editor.locator('.bn-toggle-button').click();
  await expect(editor.getByText('A queue in front.')).toBeHidden();
  await expect(editor.getByText('Visible.')).toBeVisible();
  await reload(page);
  await expect(editor.getByText('Visible.')).toBeVisible();
  await expect(editor.getByText('A queue in front.')).toBeHidden();
  expect(await readMarkdown(server, id)).toContain('A queue in front.');
});

test('Backspace never moves a line into a part that is closed', async ({ page, server }) => {
  const id = await writeConcept(
    server,
    '<details>\n<summary>Great</summary>\n\nInside.\n\n</details>\n\nAfter\n',
  );
  const editor = await open(page, id);
  await expect(editor.getByText('Inside.')).toBeHidden();
  await editor.getByText('After').click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Backspace');
  await expect(editor.getByText('Inside.After')).toBeVisible();
});

test('a template with a closed part opens where writing begins', async ({ page, server }) => {
  const source = await writeConcept(server, '## Great\n\nA queue in front.\n');
  const editor = await open(page, source);
  await editor.getByText('Great').dblclick();
  await turnInto(page, 'Toggle heading 2');
  await waitUntilSaved(page);
  await page.getByRole('button', { name: 'Concept actions' }).click();
  await page.getByRole('menuitem', { name: 'Save as template…' }).click();
  await page.keyboard.type('Solutions');
  await page.getByText('Only the headings').click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved the template “Solutions”')).toBeVisible();

  await open(page, await writeConcept(server));
  await page.keyboard.type('/solutions');
  await page.getByRole('option', { name: 'Solutions' }).click();
  await expect(editor.getByText('Great')).toBeVisible();
  await page.keyboard.type('A queue of my own');
  await expect(editor.getByText('A queue of my own')).toBeVisible();
});

test('the headings of a long answer appear with it, and lead to their section', async ({
  page,
  server,
}) => {
  const section = (title: string) =>
    [
      `## ${title}`,
      ...Array.from(
        { length: 16 },
        (_, i) => `Line ${i} about ${title}, which goes on for a while.`,
      ),
    ].join('\n\n');
  const names = ['Requirements', 'Core entities', 'Deep dives'];
  const { id } = await server.request<{ id: string }>('POST', '/questions', {
    title: 'Design a shop for tickets',
    answer: { markdown: names.map(section).join('\n\n') },
  });
  await page.goto('/questions');
  await page.goto(`/questions/${id}`);
  const headings = page.getByRole('navigation', { name: 'On this page' });
  await expect(page.getByRole('button', { name: /Reveal answer/ })).toBeVisible();
  await expect(headings).toHaveCount(0);
  await page.getByRole('button', { name: /Reveal answer/ }).click();
  await expect(headings.getByRole('button')).toHaveText(names);

  await headings.getByRole('button', { name: 'Core entities' }).click();
  await expect(pageEditor(page).getByText('Core entities', { exact: true })).toBeInViewport();
  await expect(headings.locator('[aria-current]')).toHaveText('Core entities');
  await expect(page).toHaveURL(`/main/questions/${id}`);
  // To the end, where the last section cannot come up to the top any more.
  await page.mouse.move(400, 400);
  await page.mouse.wheel(0, 5000);
  await expect(headings.locator('[aria-current]')).toHaveText('Deep dives');
});

test('a short text has no list of its headings', async ({ page, server }) => {
  const editor = await open(page, await writeConcept(server, '# A\n\n# B\n\n# C\n\nShort.\n'));
  await expect(editor.getByText('Short.')).toBeVisible();
  await expect(page.getByText('On this page')).toHaveCount(0);
});

test.describe('a page from elsewhere looks the same after pasting', () => {
  async function paste(editor: Locator, content: Record<string, string>): Promise<void> {
    await editor.evaluate((element, types) => {
      const clipboardData = new DataTransfer();
      for (const [type, text] of Object.entries(types)) clipboardData.setData(type, text);
      element.dispatchEvent(
        new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }),
      );
    }, content);
  }
  const example = (file: string) => readFileSync(`${EXAMPLES}/${file}`, 'utf8');

  test('from Hello Interview, with boxes, solutions and code', async ({ page, server }) => {
    const id = await writeConcept(server, 'Mine\n');
    const editor = await open(page, id);
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await paste(editor, {
      'text/html': example('hello-interview.html'),
      'text/plain': example('hello-interview.txt'),
    });
    await expect(boxes(editor)).toHaveCount(2);
    await expect(editor.getByText('Great Solution')).toBeVisible();
    await expect(editor.getByText('Keep the lock in Redis')).toBeHidden();
    // The colors of the code.
    await expect(editor.locator('.shiki', { hasText: 'await' })).toBeVisible();

    await waitUntilSaved(page);
    const pasted = await readMarkdown(server, id);
    expect(pasted).toContain('Keep the lock in Redis');
    await page.keyboard.press('Control+z');
    await expect(boxes(editor)).toHaveCount(0);
    await expect(editor.getByText('Mine')).toBeVisible();
    await page.keyboard.press('Control+Shift+z');
    await reload(page);
    await expect(boxes(editor)).toHaveCount(2);
    expect(await readMarkdown(server, id)).toBe(pasted);
  });

  test('from Notion, into the middle of a text', async ({ page, server }) => {
    const id = await writeConcept(server, 'Before\n\nAfter\n');
    const editor = await open(page, id);
    await editor.getByText('Before').click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await paste(editor, {
      'text/_notion-blocks-v3-production': example('notion.json'),
      'text/html': example('notion.html'),
      'text/plain': example('notion.md'),
    });
    await expect(boxes(editor)).toHaveCount(1);
    await waitUntilSaved(page);
    const markdown = await readMarkdown(server, id);
    expect(markdown).toMatch(/^Before\n\n<details>\n<summary><h2>Selling tickets<\/h2>/);
    expect(markdown).toMatch(/> \[!TIP\]\n> Say what happens when the buyer \*\*leaves\*\*\./);
    expect(markdown).toMatch(/\n\nAfter\n$/);
  });

  for (const mine of ['', 'Mine. ']) {
    test(`into a box ${mine ? 'with a text' : 'that is empty'}`, async ({ page, server }) => {
      const id = await writeConcept(server);
      const editor = await open(page, id);
      await page.keyboard.type('/tip');
      await page.keyboard.press('Enter');
      await page.keyboard.type(mine);
      await paste(editor, { 'text/plain': 'One\n\n- Two\n\nThree' });
      await page.keyboard.type('!');
      await expect(boxes(editor)).toHaveCount(1);
      await waitUntilSaved(page);
      expect(await readMarkdown(server, id)).toBe(
        `> [!TIP]\n> ${mine}One\n>\n> - Two\n>\n> Three!\n`,
      );
    });
  }

  test('and says when the website has kept something for itself', async ({ page, server }) => {
    const editor = await open(page, await writeConcept(server));
    await paste(editor, { 'text/html': example('hello-interview-closed.html') });
    await expect(page.getByText('2 folded parts came without their text')).toBeVisible();
  });
});
