import { isEmptyDocument, replaceWithMarkdown, type DocBlock, type Id } from '@/domain';
import type { TableName } from '@/contract';
import { ApiError } from '../http/errors';
import { edit, requireExpected, type Editor } from '../shared/edit';
import type { Selection } from '../shared/selection';
import { requireVersion, type Step } from '../shared/steps';
import { acceptBlocks, blocksById } from './blocks';
import { partsOf, replaceIn, withoutNested } from './parts';
import type { Addition, DocumentChange, Replacement, SentBlock } from './schema';
import { textOf, type Text } from './read';
import { targetOf } from './target';
import { loadShown, newIdPrefix, referencesIn, toBlocks, writeText } from './text';

interface Result {
  blocks: DocBlock[];
  written: readonly DocBlock[];
  removed: readonly DocBlock[];
}

/** One change of a text. Several can follow each other in one step. */
export interface TextChange {
  /** The blocks that are new, to find the files and drawings that they show. */
  sent?: readonly SentBlock[];
  isWholeText?: boolean;
  /** It was there before, so nothing in it has to be checked. */
  isEarlier?: boolean;
  change: (current: DocBlock[]) => Result;
}

interface EditedText {
  id: Id;
  version: string;
  owner: Text['owner'];
  written: DocBlock[];
  removed: DocBlock[];
}

/** All changes of a text go through here, so that none of them can forget a rule. */
export function textEdit(
  editor: Editor,
  id: Id,
  changes: readonly TextChange[],
  /** The version that the caller has read, when he does not send it as a header. */
  seen?: string,
): Step<EditedText> {
  const target = targetOf(id);
  const sent = changes.flatMap((it) => it.sent ?? []);
  const isWholeText = changes.some((it) => it.isWholeText);
  const isEarlier = changes.some((it) => it.isEarlier);
  const load: Selection[] = [
    target.documents,
    target.concepts,
    target.questions,
    target.attempts,
    target.templates,
    ...loadShown(referencesIn(sent), target),
  ];
  return {
    load,
    change: (copy) => {
      const everything = <K extends TableName>(table: K) =>
        copy.list(table).map((value) => copy.found(table, value.id));
      const {
        documentId,
        document,
        blocks: before,
        owner,
      } = textOf(id, {
        documents: everything('documents'),
        concepts: everything('concepts'),
        questions: everything('questions'),
        attempts: everything('attempts'),
        templates: everything('templates'),
      });
      if (owner?.table === 'attempts') {
        throw new ApiError(
          'forbidden',
          'This is an attempt of the user, which shows what they knew that day. It can only be read. What they should know is the answer to the question',
        );
      }
      if (isWholeText && !editor.expected && !seen && !isEmptyDocument(before)) {
        throw new ApiError(
          'version_required',
          'There is a text already. Read it first and send its version along (the API takes it as If-Match), so that you replace nothing that you have not seen. To change only some paragraphs, send only these: POST /documents/{id}/blocks',
        );
      }
      const version = document?.version ?? 'there is no text yet';
      requireExpected(editor, version);
      requireVersion(version, seen);
      let blocks = before;
      const written: DocBlock[] = [];
      const removed: DocBlock[] = [];
      for (const { change } of changes) {
        const result = change(blocks);
        blocks = result.blocks;
        written.push(...result.written);
        removed.push(...result.removed);
      }
      writeText(copy, { owner, id: documentId, blocks, isEarlier });
      return {
        id: documentId,
        version: copy.found('documents', documentId).version,
        owner,
        written,
        removed,
      };
    },
  };
}

function editText(editor: Editor, id: Id, textChange: TextChange): Promise<DocumentChange> {
  const { load, change } = textEdit(editor, id, [textChange]);
  return edit(editor, {
    load,
    change: (copy) => {
      const { owner: _, written, ...answer } = change(copy);
      return { ...answer, written: partsOf(written) };
    },
  });
}

function requireNothingLost(endangered: readonly DocBlock[]): void {
  if (endangered.length === 0) return;
  const ids = endangered.map(({ id }) => `"${id}"`).join(', ');
  throw new ApiError(
    'loses_formatting',
    `Nothing was changed: ${ids} would disappear, with formatting that Markdown cannot express (a color, underlined text, the width of an image, a drawing and so on). Read format=blocks and send "blocks" instead of "markdown". Only if the user wants to lose it: send "discardFormatting": true`,
    { blockIds: endangered.map(({ id }) => id) },
  );
}

/** What is only in one of two texts, compared by their outermost blocks. */
function differenceOf(
  before: readonly DocBlock[],
  after: readonly DocBlock[],
  keyOf: (block: DocBlock) => unknown,
) {
  const without = (blocks: readonly DocBlock[], others: readonly DocBlock[]) => {
    const known = new Set(others.map(keyOf));
    return blocks.filter((block) => !known.has(keyOf(block)));
  };
  return { written: without(after, before), removed: without(before, after) };
}

export function textReplacement({
  markdown,
  blocks: sent = [],
  discardFormatting,
}: Replacement): TextChange {
  const idPrefix = newIdPrefix();
  return {
    sent: markdown === undefined ? sent : toBlocks({ markdown }),
    isWholeText: true,
    change: (before) => {
      if (markdown === undefined) {
        const blocks = acceptBlocks(sent, blocksById(before));
        return { blocks, ...differenceOf(before, blocks, (block) => JSON.stringify(block)) };
      }
      const { blocks, endangered } = replaceWithMarkdown(before, markdown, idPrefix);
      if (!discardFormatting) requireNothingLost(endangered);
      // What has stayed is still the same object.
      return { blocks, ...differenceOf(before, blocks, (block) => block) };
    },
  };
}

export const replaceText = (
  editor: Editor,
  id: Id,
  replacement: Replacement,
): Promise<DocumentChange> => editText(editor, id, textReplacement(replacement));

const noSuchBlock = (id: string): ApiError =>
  new ApiError(
    'not_found',
    `There is no block "${id}" in this document. GET /documents/{id}?format=parts lists all`,
  );

export function textAddition({ after, ...content }: Addition): TextChange {
  const added = toBlocks(content);
  return {
    sent: added,
    change: (before) => {
      const result = (blocks: DocBlock[]) => ({ blocks, written: added, removed: [] });
      if (after === undefined) return result(addedAtEnd(before, added));
      if (after === null) return result([...added, ...before]);
      const blocks = replaceIn(before, after, (block) => [block, ...added]);
      if (!blocks) throw noSuchBlock(after);
      return result(blocks);
    },
  };
}

export const addText = (editor: Editor, id: Id, addition: Addition): Promise<DocumentChange> =>
  editText(editor, id, textAddition(addition));

/** The editor keeps an empty line at the end to write on. Text belongs before it. */
function addedAtEnd(before: readonly DocBlock[], added: readonly DocBlock[]): DocBlock[] {
  const last = before.at(-1);
  const isLineToWriteOn = last?.type === 'paragraph' && isEmptyDocument([last]);
  return before.toSpliced(isLineToWriteOn ? -1 : before.length, 0, ...added);
}

/** What is nested below the block stays below the first new one, unless that brings its own. */
export function blockReplacement(
  blockId: string,
  { markdown, blocks: sent = [], discardFormatting }: Replacement,
): TextChange {
  const idPrefix = newIdPrefix();
  return {
    sent: markdown === undefined ? sent : toBlocks({ markdown }),
    change: (before) => {
      let written: DocBlock[] = [];
      let removed: DocBlock[] = [];
      const blocks = replaceIn(before, blockId, (block) => {
        const own = withoutNested(block);
        let keepsNested = sent[0]?.children === undefined;
        if (markdown === undefined) {
          const [first, ...others] = sent;
          written = acceptBlocks(
            first ? [{ ...first, id: first.id ?? blockId }, ...others] : [],
            blocksById([block]),
          );
        } else {
          const { blocks: parsed, endangered } = replaceWithMarkdown([own], markdown, idPrefix);
          if (!discardFormatting) requireNothingLost(endangered);
          written = parsed;
          keepsNested = parsed[0]?.children.length === 0;
        }
        const [first, ...others] = written;
        if (!first) {
          throw new ApiError(
            'bad_request',
            'There is no text to put in its place. To remove the block, use DELETE',
          );
        }
        written = [
          { ...first, id: blockId, children: keepsNested ? block.children : first.children },
          ...others,
        ];
        removed = [block];
        return written;
      });
      if (!blocks) throw noSuchBlock(blockId);
      return { blocks, written, removed };
    },
  };
}

export const replaceBlock = (
  editor: Editor,
  id: Id,
  blockId: string,
  replacement: Replacement,
): Promise<DocumentChange> => editText(editor, id, blockReplacement(blockId, replacement));

export const blockRemoval = (blockId: string): TextChange => ({
  change: (before) => {
    const removed: DocBlock[] = [];
    const blocks = replaceIn(before, blockId, (block) => {
      removed.push(block);
      return [];
    });
    if (!blocks) throw noSuchBlock(blockId);
    return { blocks, written: [], removed };
  },
});

export const removeBlock = (editor: Editor, id: Id, blockId: string): Promise<DocumentChange> =>
  editText(editor, id, blockRemoval(blockId));
