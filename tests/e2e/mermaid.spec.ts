import { deflateSync } from 'node:zlib';
import type { Locator, Page } from '@playwright/test';
import { pageEditor } from './editors';
import { expect, reload, test, waitUntilSaved } from './fixtures';
import { readStored } from './stored';

const CODE = 'sequenceDiagram\n    Client->>API: BEGIN; UPDATE users';
const LINK = `https://mermaid.live/edit#pako:${deflateSync(JSON.stringify({ code: 'flowchart LR\n    A[Pod] --> B' })).toString('base64url')}`;

const diagrams = (within: Locator) => within.getByRole('link', { name: /^Mermaid/ });
const code = (page: Page) => page.getByRole('textbox', { name: 'Code' });

async function paste(target: Locator, text: string): Promise<void> {
  await target.evaluate((element, words) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', words);
    element.dispatchEvent(
      new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }),
    );
  }, text);
}

async function choose(page: Page, diagram: Locator, action: string): Promise<void> {
  await diagram.click({ button: 'right' });
  await page.getByRole('menuitem', { name: action }).click();
}

/** A page without a text, with the cursor in it. Nothing is asked of the real website. */
async function openEmptyPage(page: Page): Promise<Locator> {
  await page
    .context()
    .route('https://mermaid.live/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<title>A diagram</title>' }),
    );
  await page.goto('/concepts/cpt_raft');
  const editor = pageEditor(page);
  await editor.click();
  return editor;
}

test('a diagram is pasted, and one Ctrl+Z gives back what was pasted', async ({ page }) => {
  const editor = await openEmptyPage(page);
  await paste(editor, `\`\`\`mermaid\n${CODE}\n\`\`\``);
  await expect(diagrams(editor)).toHaveText('Mermaid · sequence diagram');
  await page.keyboard.press('Control+z');
  await expect(diagrams(editor)).toHaveCount(0);
  await expect(editor).toContainText('BEGIN; UPDATE users');
  await page.keyboard.press('Control+Shift+z');
  await expect(diagrams(editor)).toHaveCount(1);

  // He goes on writing below it, and a link is read after a moment.
  await page.keyboard.type('Below it');
  await page.keyboard.press('Enter');
  await paste(editor, LINK);
  await expect(diagrams(editor)).toHaveText(['Mermaid · sequence diagram', 'Mermaid · flowchart']);
  const unreadable = 'https://mermaid.live/edit#pako:hello';
  await paste(editor, unreadable);
  await expect(editor.getByRole('link', { name: unreadable })).toBeVisible();

  await page.keyboard.press('Enter');
  await page.keyboard.type('```text ');
  await paste(editor, CODE);
  await expect(editor.locator('pre')).toContainText('sequenceDiagram');
  await expect(diagrams(editor)).toHaveCount(2);
  await reload(page);
  await expect(diagrams(editor)).toHaveCount(2);
  await expect(editor).toContainText('Below it');
});

test('a diagram is added, opened, changed and deleted, and an old version has it', async ({
  page,
  server,
}) => {
  const editor = await openEmptyPage(page);
  const add = async () => {
    const option = page.getByRole('option', { name: /Mermaid/ });
    await expect(option).toHaveCount(0);
    await expect(editor).toBeFocused();
    await page.keyboard.type('/mermaid');
    await option.click();
    await expect(code(page)).toBeFocused();
  };
  await add();
  await page.keyboard.press('Control+Enter');
  await page.keyboard.press('Escape');
  await expect(code(page)).toHaveCount(0);
  await expect(diagrams(editor)).toHaveCount(0);

  await add();
  await code(page).fill('https://mermaid.live/edit#pako:hello');
  await expect(page.getByText('This link cannot be read')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();
  await code(page).fill(CODE);
  await page.getByRole('textbox', { name: 'Name of the diagram' }).fill('Key rotation');
  await page.keyboard.press('Control+Enter');
  await expect(diagrams(editor)).toHaveText('Mermaid · Key rotation');

  const opened = page.waitForEvent('popup');
  await diagrams(editor).click();
  const tab = await opened;
  await expect(tab).toHaveURL(/^https:\/\/mermaid\.live\/view#pako:/);
  await tab.close();

  await choose(page, diagrams(editor), 'Change code');
  await expect(code(page)).toHaveValue(CODE);
  await code(page).fill(`${CODE}\n    API-->>Client: ok`);
  await page.getByRole('button', { name: 'Save' }).click();
  await waitUntilSaved(page);
  const { blocks } = await readStored(server, 'documents', 'doc_cpt_raft');
  expect(JSON.stringify(JSON.parse(String(blocks)))).toContain('API-->>Client: ok');

  await page.getByRole('radio', { name: 'View' }).click();
  await diagrams(page.getByRole('main')).click({ button: 'right' });
  await expect(page.getByRole('menuitem')).toHaveText(['Copy code']);
  await page.keyboard.press('Escape');
  await page.getByRole('radio', { name: 'Edit' }).click();

  await choose(page, diagrams(editor), 'Delete');
  await expect(diagrams(editor)).toHaveCount(0);
  // The menu gives the keyboard back a few milliseconds later.
  await expect(editor).toBeFocused();
  await page.keyboard.press('Control+z');
  await expect(diagrams(editor)).toHaveCount(1);
  await page.keyboard.press('Control+Shift+z');
  await expect(diagrams(editor)).toHaveCount(0);

  await page.getByRole('button', { name: 'Concept actions' }).click();
  await page.getByRole('menuitem', { name: 'Version history…' }).click();
  const history = page.getByRole('dialog', { name: 'Version history' });
  await history.getByRole('list', { name: 'Versions' }).getByRole('button').nth(1).click();
  const preview = history.getByRole('region', { name: 'Preview' });
  await expect(diagrams(preview)).toHaveText('Mermaid · Key rotation');
  await preview.getByRole('button', { name: 'Restore this version' }).click();
  await expect(diagrams(editor)).toHaveText('Mermaid · Key rotation');
});
