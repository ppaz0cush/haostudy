import { readFileSync } from 'node:fs';
import { BlockNoteEditor } from '@blocknote/core';
import { GapCursor } from '@tiptap/pm/gapcursor';
import { describe, expect, it, vi } from 'vitest';
import { blocksToMarkdown, markdownToBlocks, type DocBlock } from '@/domain';
import { fromEditor, schema, toEditor, type DocumentEditor } from './editor-schema';
import { NOTION_TYPE } from './notion-blocks';
import { pasteContent } from './pasted-content';
import { translateHtml } from './pasted-html';
import { openEditor, setCursor } from './testing';

const example = (file: string) =>
  readFileSync(`${import.meta.dirname}/pasted-examples/${file}`, 'utf8');

/** The pasted text as Markdown, and whether the editor was left to do it alone. */
function paste(clipboard: Record<string, string>, prepare?: (editor: DocumentEditor) => void) {
  // Boxes are drawn by React, which only takes part on the page. What arrives there is for the scenario in the browser.
  const editor = BlockNoteEditor.create({ schema });
  prepare?.(editor);
  let pasted: DocBlock[] = [];
  vi.spyOn(editor, 'pasteHTML').mockImplementation((html, isRaw) => {
    if (!isRaw) pasted = fromEditor(editor.tryParseHTMLToBlocks(html));
  });
  vi.spyOn(editor, 'blocksToFullHTML').mockImplementation((blocks) => {
    pasted = fromEditor(blocks);
    return '';
  });
  const asUsual = vi.fn();
  void pasteContent(clipboardEvent(clipboard), editor, asUsual);
  return { asUsual, markdown: blocksToMarkdown(pasted) };
}

const clipboardEvent = (content: Record<string, string>) => {
  const clipboardData = {
    types: Object.keys(content),
    getData: (type: string) => content[type] ?? '',
  };
  return { clipboardData } as unknown as ClipboardEvent;
};

describe('Pasting a page', () => {
  it('from GitHub keeps alerts, folded parts, tasks, tables and the language of code', () => {
    const { markdown } = paste({
      'text/html': example('github.html'),
      'text/plain': example('github.txt'),
    });
    expect(markdown).toMatchInlineSnapshot(`
      "## Selling tickets

      > [!WARNING]
      > A seat must not be sold **twice**.
      >
      > - Lock it
      > - Pay for it

      \`\`\`python
      # one seat, one buyer
      def reserve(seat):
          return lock(seat)
      \`\`\`

      - [x] Read about locks
      - [ ] Try it again

      <details>
      <summary>Great</summary>

      A queue in front of it, see [queues](https://example.com/queue).

      </details>

      | Store | Speed |
      | --- | --- |
      | Redis | fast |
      "
    `);
  });

  it('from Hello Interview keeps boxes, solutions and code, though its text looks like Markdown', () => {
    const { markdown } = paste({
      'text/html': example('hello-interview.html'),
      'text/plain': example('hello-interview.txt'),
    });
    expect(markdown).toMatchInlineSnapshot(`
      "## Deep Dives

      Two people want the same seat at the same time.

      > [!TIP]
      > Say what happens when the buyer **leaves**.
      >
      > Then name the time limit.

      > [!NOTE]
      > A lock is not a sale.

      \`\`\`javascript
      // # seats
      const seat = await lock(id);
      \`\`\`

      <details>
      <summary>Bad Solution</summary>

      ###### Approach

      Lock the row in the database.

      ###### Challenges

      Everybody waits.

      </details>

      <details>
      <summary>Great Solution</summary>

      ###### Approach

      Keep the lock in Redis, with a time limit.

      </details>
      "
    `);
  });

  it('from Notion keeps what only its own format says', () => {
    const { markdown } = paste({
      [NOTION_TYPE]: example('notion.json'),
      'text/html': example('notion.html'),
      'text/plain': example('notion.md'),
    });
    expect(markdown).toMatchInlineSnapshot(`
      "<details>
      <summary><h2>Selling tickets</h2></summary>

      Two people want the same seat.

      </details>

      > [!TIP]
      > Say what happens when the buyer **leaves**.
      >
      > - Name the time limit

      <details>
      <summary>Great</summary>

      A queue, see [queues](https://example.com/queue).

      </details>

      - [x] Try it again

      \`\`\`python
      # one seat, one buyer
      reserve(seat)
      \`\`\`

      ---

      | Store | Speed |
      | --- | --- |
      | \`Redis\` | fast |
      "
    `);
  });

  it('from Notion keeps what is beside each other', () => {
    const records = {
      list: { type: 'column_list', content: ['left', 'right'] },
      left: { type: 'column', parent_id: 'list', format: { column_ratio: 0.75 }, content: ['a'] },
      right: { type: 'column', parent_id: 'list', format: { column_ratio: 0.25 }, content: ['b'] },
      a: { type: 'text', properties: { title: [['Left']] } },
      b: { type: 'text', properties: { title: [['Right']] } },
    };
    const block = Object.fromEntries(
      Object.entries(records).map(([id, value]) => [id, { value: { id, ...value } }]),
    );
    const { markdown } = paste({
      [NOTION_TYPE]: JSON.stringify({ blocks: [{ blockId: 'list', blockSubtree: { block } }] }),
    });
    expect(markdown).toBe(
      '<columns>\n<column width="1.5">\n\nLeft\n\n</column>\n\n<column width="0.5">\n\nRight\n\n</column>\n</columns>\n',
    );
  });

  it('from Notion uses its Markdown when its own format holds something unknown', () => {
    const unknown = example('notion.json').replace('"divider"', '"transclusion_reference"');
    const { markdown } = paste({
      [NOTION_TYPE]: unknown,
      'text/html': example('notion.html'),
      'text/plain': example('notion.md'),
    });
    expect(markdown).toMatchInlineSnapshot(`
      "## Selling tickets

      > [!TIP]
      > Say what happens when the buyer **leaves**.
      >
      > - Name the time limit

      - [ ] Read about locks
      - [x] Try it again
      - Great

        A queue in front of it.

      \`\`\`python
      # one seat, one buyer
      reserve(seat)
      \`\`\`
      "
    `);
  });

  it('from an AI chat takes a selection, and the Markdown of its copy button', () => {
    expect(paste({ 'text/html': example('ai-chat.html') }).markdown).toMatchInlineSnapshot(`
      "### Why a time limit?

      The load is n / t requests.

      \`\`\`python
      # one seat
      lock(seat)
      \`\`\`
      "
    `);
    expect(paste({ 'text/plain': example('ai-chat.md') }).markdown).toMatchInlineSnapshot(`
      "### Why a time limit?

      The load is **high**.

      1. Lock it
      2. Pay for it

      > [!TIP]
      > Say it aloud.

      \`\`\`python
      # one seat
      lock(seat)
      \`\`\`
      "
    `);
  });
});

it('counts the folded parts that the website has not handed out', () => {
  const { html, missing } = translateHtml(example('hello-interview-closed.html'));
  expect(missing).toBe(2);
  expect(html).toContain('<summary>Great Solution</summary>');
});

it('keeps the stars of a calculation', () => {
  const { markdown } = paste({ 'text/plain': '5 * 3 * 2 costs *much*' });
  expect(markdown).toBe('5 \\* 3 \\* 2 costs *much*\n');
});

describe('The editor pastes on its own', () => {
  it.each([
    ['its own blocks', { 'blocknote/html': '<p>a</p>', 'text/html': '<p>a</p>' }],
    ['plain text', { 'text/plain': 'Only words' }],
    ['Google Docs', { 'text/html': example('google-docs.html'), 'text/plain': 'Selling tickets' }],
  ])('%s', (_, clipboard) => {
    expect(paste(clipboard).asUsual).toHaveBeenCalledOnce();
  });

  it('into code, where everything is only text', () => {
    const editor = openEditor(markdownToBlocks('```\nseat\n```'));
    setCursor(editor, 'seat');
    const asUsual = vi.fn();
    void pasteContent(clipboardEvent({ 'text/plain': '> [!NOTE]\n> a' }), editor, asUsual);
    expect(asUsual).toHaveBeenCalledOnce();
  });

  it('but not below code, where the cursor stands before there is a line', () => {
    const { asUsual, markdown } = paste({ 'text/plain': '> [!NOTE]\n> a' }, (editor) => {
      editor.replaceBlocks(editor.document, toEditor(markdownToBlocks('```\nseat\n```')));
      editor.transact((tr) =>
        tr.setSelection(new GapCursor(tr.doc.resolve(tr.doc.content.size - 1))),
      );
    });
    expect(asUsual).not.toHaveBeenCalled();
    expect(markdown).toBe('> [!NOTE]\n> a\n');
  });
});
