import { markdownToBlocks, type DocBlock } from '@/domain';
import { plural } from '@/shared/lib/format';
import { toast } from '@/shared/ui/toast';
import { toEditor, type DocumentEditor } from './editor-schema';
import { NOTION_TYPE, readNotionBlocks } from './notion-blocks';
import { translateHtml } from './pasted-html';

type DefaultPasteHandler = (options?: { prioritizeMarkdownOverHTML?: boolean }) => unknown;

/**
 * Inserts text from elsewhere. The editor reads most of it well. This steps in where it would lose something: boxes, folded
 * parts, the language of code, and all formatting of a page whose plain text happens to look like Markdown.
 */
export function pasteContent(
  { clipboardData: data }: ClipboardEvent,
  editor: DocumentEditor,
  pasteAsUsual: DefaultPasteHandler,
): void {
  if (!data || isOwnFormat(data) || isInCode(editor)) {
    pasteAsUsual();
    return;
  }
  const fromNotion = readNotionBlocks(data.getData(NOTION_TYPE));
  if (fromNotion) {
    insert(editor, fromNotion);
    return;
  }
  const html = data.getData('text/html');
  const text = data.getData('text/plain');
  if (!html || isSourceOf(text, html)) {
    if (OWN_MARKS.test(text)) insert(editor, markdownToBlocks(text));
    else pasteAsUsual();
    return;
  }
  if (FROM_OFFICE.test(html)) {
    pasteAsUsual({ prioritizeMarkdownOverHTML: false });
    return;
  }
  const { html: translated, missing } = translateHtml(html);
  editor.pasteHTML(translated);
  if (missing > 0) {
    toast({
      title: `${plural(missing, 'folded part')} came without ${missing === 1 ? 'its' : 'their'} text`,
      description:
        'The website only hands out what is open. Open the parts there, then copy the page again.',
    });
  }
}

/** Blocks of a document, and code from an editor that says so. */
const isOwnFormat = (data: DataTransfer): boolean =>
  ['blocknote/html', 'vscode-editor-data', 'text/markdown'].some((type) =>
    data.types.includes(type),
  );

/** The editor knows the ways of Word, Excel and Google, which need more than their elements. */
const FROM_OFFICE =
  /docs-internal-guid-|google-sheets-html-origin|urn:schemas-microsoft-com|mso-list/;

/** What the Markdown of the editor does not know, and ours does. */
const OWN_MARKS = /^\s*(?:> ?\[!\w+\]|<details[\s>]|<aside[\s>])/im;

const isInCode = (editor: DocumentEditor): boolean =>
  editor.getTextCursorPosition().block.type === 'codeBlock';

/** What HTML may contain, and how the same thing begins in Markdown. */
const SIGNS: readonly [elements: string, markdown: RegExp][] = [
  ['h1, h2, h3, h4, h5, h6', /^ {0,3}#{1,6} /m],
  ['li', /^\s*(?:[-*+]|\d+[.)]) /m],
  ['pre', /^\s*(?:```|~~~)/m],
  ['table', /^\s*\|.*\|/m],
  ['strong', /\*\*|__/],
  ['a[href]', /\]\(|https?:/],
  ['code', /`/],
];

/**
 * Whether the text is the Markdown behind the page, as Notion and the copy buttons of AI chats offer it. The text of an
 * ordinary page can look like Markdown, too: a comment in its code is enough. But then it does not have all the signs.
 */
function isSourceOf(text: string, html: string): boolean {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  return SIGNS.every(([elements, sign]) => !body.querySelector(elements) || sign.test(text));
}

function insert(editor: DocumentEditor, blocks: DocBlock[]): void {
  editor.pasteHTML(editor.blocksToFullHTML(toEditor(blocks)), true);
}
