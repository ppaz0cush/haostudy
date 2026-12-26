import { isEmptyDocument, replaceWithMarkdown, type DocBlock, type Id } from '@/domain';
import type { TableName } from '@/contract';
import { ApiError } from '../http/errors';
import { edit, requireExpected, type Editor } from '../shared/edit';
import type { Selection } from '../shared/selection';
import { acceptBlocks, blocksById } from './blocks';
import { partsOf, replaceIn, withoutNested } from './parts';
import type { Addition, DocumentChange, Replacement, SentBlock } from './schema';
import { textOf } from './read';
import { targetOf } from './target';
import { loadShown, newIdPrefix, referencesIn, toBlocks, writeText } from './text';

interface TextChange {
  /** The blocks that are new, to find the files and drawings that they show. */
  sent?: readonly SentBlock[];
  isWholeText?: boolean;
  change: (current: DocBlock[]) => {
    blocks: DocBlock[];
    written: readonly DocBlock[];
    removed: readonly DocBlock[];
  };
}

/** All changes of a text go through here, so that none of them can forget a rule. */
function editDocument(
  editor: Editor,
  id: Id,
  { sent = [], isWholeText = false, change }: TextChange,
): Promise<DocumentChange> {
  const target = targetOf(id);
  const load: Selection[] = [
    target.documents,
    target.concepts,
    target.questions,
    target.attempts,
    target.templates,
    ...loadShown(referencesIn(sent), target),
  ];
  return edit(editor, {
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
      if (isWholeText && !editor.expected && !isEmptyDocument(before)) {
        throw new ApiError(
          'version_required',
          'There is a text already. Read it first and send its version as If-Match, so that you replace nothing that you have not seen. To change only some paragraphs, use POST /documents/{id}/blocks and PUT or DELETE /documents/{id}/blocks/{blockId}',
        );
      }
      requireExpected(editor, document?.version ?? 'there is no text yet');
      const { blocks, written, removed } = change(before);
      writeText(copy, { owner, id: documentId, blocks });
      return {
        id: documentId,
        version: copy.found('documents', documentId).version,
        written: partsOf(written),
        removed: [...removed],
      };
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
function differenceOf(before: readonly DocBlock[], after: readonly DocBlock[]) {
  const without = (blocks: readonly DocBlock[], others: readonly DocBlock[]) => {
    const known = new Set(others.map((block) => JSON.stringify(block)));
    return blocks.filter((block) => !known.has(JSON.stringify(block)));
  };
  return { written: without(after, before), removed: without(before, after) };
}

export const replaceText = (
  editor: Editor,
  id: Id,
  { markdown, blocks: sent = [], discardFormatting }: Replacement,
): Promise<DocumentChange> => {
  const idPrefix = newIdPrefix();
  return editDocument(editor, id, {
    sent: markdown === undefined ? sent : toBlocks({ markdown }),
    isWholeText: true,
    change: (before) => {
      if (markdown === undefined) {
        const blocks = acceptBlocks(sent, blocksById(before));
        return { blocks, ...differenceOf(before, blocks) };
      }
      const { blocks, endangered } = replaceWithMarkdown(before, markdown, idPrefix);
      if (!discardFormatting) requireNothingLost(endangered);
      return { blocks, ...differenceOf(before, blocks) };
    },
  });
};

const noSuchBlock = (id: string): ApiError =>
  new ApiError(
    'not_found',
    `There is no block "${id}" in this document. GET /documents/{id}?format=parts lists all`,
  );

export const addText = (
  editor: Editor,
  id: Id,
  { after, ...content }: Addition,
): Promise<DocumentChange> => {
  const added = toBlocks(content);
  return editDocument(editor, id, {
    sent: added,
    change: (before) => {
      const result = (blocks: DocBlock[]) => ({ blocks, written: added, removed: [] });
      if (after === undefined) return result(addedAtEnd(before, added));
      if (after === null) return result([...added, ...before]);
      const blocks = replaceIn(before, after, (block) => [block, ...added]);
      if (!blocks) throw noSuchBlock(after);
      return result(blocks);
    },
  });
};

/** The editor keeps an empty line at the end to write on. Text belongs before it. */
function addedAtEnd(before: readonly DocBlock[], added: readonly DocBlock[]): DocBlock[] {
  const last = before.at(-1);
  const isLineToWriteOn = last?.type === 'paragraph' && isEmptyDocument([last]);
  return before.toSpliced(isLineToWriteOn ? -1 : before.length, 0, ...added);
}

/** What is nested below the block stays below the first new one, unless that brings its own. */
export const replaceBlock = (
  editor: Editor,
  id: Id,
  blockId: string,
  { markdown, blocks: sent = [], discardFormatting }: Replacement,
): Promise<DocumentChange> => {
  const idPrefix = newIdPrefix();
  return editDocument(editor, id, {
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
  });
};

export const removeBlock = (editor: Editor, id: Id, blockId: string): Promise<DocumentChange> =>
  editDocument(editor, id, {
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
