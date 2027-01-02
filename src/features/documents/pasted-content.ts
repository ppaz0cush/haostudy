import { CALLOUT_BLOCK, markdownToBlocks, type DocBlock } from '@/domain';
import { plural } from '@/shared/lib/format';
import { toast } from '@/shared/ui/toast';
import { toEditor, type DocumentEditor, type EditorBlock } from './editor-schema';
import { NOTION_TYPE, readNotionBlocks } from './notion-blocks';
import { translateHtml } from './pasted-html';
import { pasteMermaid } from './pasted-mermaid';
import { siblingsOf } from './turn-into';

type DefaultPasteHandler = (options?: { prioritizeMarkdownOverHTML?: boolean }) => unknown;

/**
 * Inserts text from elsewhere. The editor reads most of it well. This steps in where it would lose something: boxes, folded
 * parts, the language of code, and all formatting of a page whose plain text happens to look like Markdown.
 */
export function pasteContent(
  event: ClipboardEvent,
  editor: DocumentEditor,
  pasteAsUsual: DefaultPasteHandler,
): void | Promise<void> {
  const box = editor.getTextCursorPosition().block;
  const outside = new Set(siblingsOf(editor, box).map(({ id }) => id));
  const finish = () => {
    if (box.type === CALLOUT_BLOCK) putIntoBox(editor, box.id, outside);
  };
  const text = event.clipboardData?.getData('text/plain') ?? '';
  const isOwn = event.clipboardData?.types.includes('blocknote/html');
  const diagram = isOwn || isInCode(editor) ? null : pasteMermaid(editor, text);
  if (diagram instanceof Promise) return diagram.then(finish);
  if (!diagram) insertContent(event, editor, pasteAsUsual);
  finish();
}

/**
 * The editor leaves only the beginning in the first line of a box, and puts everything else below the box. Into an empty
 * one, it puts a second box of the same kind.
 */
function putIntoBox(editor: DocumentEditor, boxId: string, outside: ReadonlySet<string>): void {
  const box = editor.getBlock(boxId);
  if (!box) return;
  const added = siblingsOf(editor, box).filter(({ id }) => !outside.has(id));
  const [first, ...others] = [...added, ...box.children];
  const isDoubled = !!first && isEmpty(box) && kindOf(first) === kindOf(box);
  if (!first || (!isDoubled && added.length === 0)) return;
  const end = editor.getTextCursorPosition().block.id;
  editor.transact(() => {
    if (added.length > 0) editor.removeBlocks(added);
    editor.updateBlock(
      boxId,
      isDoubled
        ? { content: first.content, children: [...first.children, ...others] }
        : { children: [first, ...others] },
    );
    editor.setTextCursorPosition(isDoubled && end === first.id ? boxId : end, 'end');
  });
}

const kindOf = ({ type, props }: EditorBlock): unknown =>
  type === CALLOUT_BLOCK && 'kind' in props && props.kind;

const isEmpty = ({ content }: EditorBlock): boolean =>
  Array.isArray(content) && content.length === 0;

function insertContent(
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

/** What the Markdown of the editor does not know, and ours does. For the editor, the stars in “5 * 3 * 2” are italics. */
const OWN_MARKS =
  /^\s*(?:> ?\[!\w+\]|<details[\s>]|<aside[\s>]|<columns>|(?:`{3,}|~{3,})\s*mermaid\b)|\S \* \S.* \* \S/im;

/** Not when the cursor stands below it, where no line is yet. */
const isInCode = (editor: DocumentEditor): boolean =>
  editor.prosemirrorState.selection.$from.parent.type.name === 'codeBlock';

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
