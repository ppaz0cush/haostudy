import {
  blocksToMarkdown,
  COLUMN,
  DRAWING_BLOCK,
  isEmptyDocument,
  notesOf,
  referencedDrawingIds,
  replaceWithMarkdown,
  withFittingColumns,
  type DocBlock,
  type Id,
} from '@/domain';
import type { TableName } from '@/contract';
import { ApiError } from '../http/errors';
import { edit, requireExpected, type Editor } from '../shared/edit';
import type { Selection } from '../shared/selection';
import { requireVersion, type Step } from '../shared/steps';
import { acceptBlocks, blocksById } from './blocks';
import { withLeftOut } from './left-out';
import { linksToOutside } from './outside';
import { isPlace, partsOf, replaceIn, withoutNested } from './parts';
import { askAbout, loadQuestions } from './questions';
import type { Addition, DocumentChange, Replacement, SentBlock } from './schema';
import { textOf, type Text } from './read';
import { targetOf } from './target';
import { loadShown, newIdPrefix, referencesIn, toBlocks, writeText } from './text';

interface Result {
  blocks: readonly DocBlock[];
  written: readonly DocBlock[];
  removed: readonly DocBlock[];
  /** Drawings of which somebody has said that they may go. No other one disappears from a page. */
  dropped?: readonly Id[];
}

/** One change of a text. Several can follow each other in one step. */
export interface TextChange {
  /** The blocks that are new, to find the files and drawings that they show. */
  sent?: readonly SentBlock[];
  /** Whether it takes the place of something that is there. */
  overwrites?: 'blocks' | 'everything';
  /** It was there before, so nothing in it has to be checked. */
  isEarlier?: boolean;
  change: (current: readonly DocBlock[]) => Result;
}

interface EditedText {
  id: Id;
  version: string;
  owner: Text['owner'];
  written: DocBlock[];
  removed: DocBlock[];
  before: readonly DocBlock[];
  after: readonly DocBlock[];
  /** Addresses of what an AI wanted to show from other websites. */
  linked: string[];
}

/** An AI changes on its own what it has read minutes ago, so there are more rules for it. */
interface FromAi {
  /** The version that it has read, if it has said one. */
  version: string | undefined;
}

/** All changes of a text go through here, so that none of them can forget a rule. */
export function textEdit(
  editor: Editor,
  id: Id,
  changes: readonly TextChange[],
  fromAi?: FromAi,
): Step<EditedText> {
  const target = targetOf(id);
  const { documentIds: _, ...selections } = target;
  const sent = changes.flatMap((it) => it.sent ?? []);
  const isWholeText = changes.some(({ overwrites }) => overwrites === 'everything');
  const needsVersion = fromAi ? changes.some(({ overwrites }) => overwrites) : isWholeText;
  const isEarlier = changes.some((it) => it.isEarlier);
  const load: Selection[] = [
    ...Object.values(selections),
    ...loadShown(referencesIn(sent), target),
    ...loadQuestions(sent),
  ];
  return {
    load,
    change: (copy) => {
      const everything = <K extends TableName>(table: K) =>
        copy.list(table).map((value) => copy.found(table, value.id));
      const owners: Required<Parameters<typeof textOf>[1]> = {
        documents: everything('documents'),
        // Others are here because the new text shows them as questions.
        concepts: everything('concepts').filter(
          ({ id: conceptId, value }) => conceptId === id || value.documentId === id,
        ),
      };
      const { documentId, document, blocks: before, owner } = textOf(id, owners);
      if (needsVersion && !editor.expected && !fromAi?.version && !isEmptyDocument(before)) {
        throw new ApiError('version_required', fromAi ? NOT_SEEN : WHOLE_TEXT_NOT_SEEN);
      }
      requireExpected(editor, document?.version ?? 'there is no text yet');
      // Whoever has read that there is no text can only send the version of something else.
      if (document) requireVersion(document.version, fromAi?.version);
      let blocks: readonly DocBlock[] = before;
      const written: DocBlock[] = [];
      const removed: DocBlock[] = [];
      const dropped = new Set<Id>();
      for (const { change } of changes) {
        const result = change(blocks);
        blocks = result.blocks;
        written.push(...result.written);
        removed.push(...result.removed);
        for (const drawingId of result.dropped ?? []) dropped.add(drawingId);
      }
      const fitting = withFittingColumns(blocks);
      const { blocks: after, linked } = fromAi
        ? linksToOutside(fitting, before)
        : { blocks: fitting, linked: [] };
      if (!isEarlier) requireDrawingsKept(before, after, dropped);
      writeText(copy, { owner, id: documentId, blocks: after, isEarlier });
      if (!isEarlier && owner) askAbout(copy, owner.id, before, after);
      return {
        id: documentId,
        version: copy.found('documents', documentId).version,
        owner,
        written,
        removed,
        before,
        after,
        linked,
      };
    },
  };
}

const WHOLE_TEXT_NOT_SEEN =
  'There is a text already. Read it first and send its version along (the API takes it as If-Match), so that you replace nothing that you have not seen. To change only some paragraphs, send only these: POST /documents/{id}/blocks';
const NOT_SEEN =
  'Nothing was changed: to replace or remove what is there, send the `version` of the text along, so that nothing disappears that the user has written since you have read it. GET /documents/{id} says it. Read the text again now, and check whether your change still makes sense';

function editText(editor: Editor, id: Id, textChange: TextChange): Promise<DocumentChange> {
  const { load, change } = textEdit(editor, id, [textChange]);
  return edit(editor, {
    load,
    change: (copy) => {
      const { id: documentId, version, written, removed } = change(copy);
      return { id: documentId, version, written: partsOf(written), removed };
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

/** Every note that is not in the new text any more. Whoever rewrites a paragraph easily forgets what is not in its words. */
function requireNotesKept(before: readonly DocBlock[], after: readonly DocBlock[]): void {
  const notesIn = (blocks: readonly DocBlock[]): string[] =>
    blocks.flatMap((block) => [...notesOf(block), ...notesIn(block.children)]);
  const kept = new Set(notesIn(after));
  const lost = notesIn(before).filter((note) => !kept.has(note));
  if (lost.length === 0) return;
  throw new ApiError(
    'loses_formatting',
    `Nothing was changed: these notes would disappear: ${lost.map((note) => JSON.stringify(note)).join(', ')}. Send them along, {==words==}{>>note<<} on words and {>>note<<} at the end of a block. Only if the user wants to lose them, or you change them on purpose: send "discardFormatting": true`,
    { blockIds: [] },
  );
}

/** A drawing can be hours of work, and nobody here sees it. So it only goes when somebody has named it, and not with something around it. */
function requireDrawingsKept(
  before: readonly DocBlock[],
  after: readonly DocBlock[],
  dropped: ReadonlySet<Id>,
): void {
  const kept = new Set([...referencedDrawingIds(after), ...dropped]);
  const gone = referencedDrawingIds(before).find((id) => !kept.has(id));
  if (gone === undefined) return;
  throw new ApiError(
    'loses_formatting',
    `Nothing was changed: the drawing "${gone}" would disappear from the page. Keep its block: ![](drawing:${gone}). Only if the user wants it gone: remove this block on its own, or send "discardFormatting": true`,
    { blockIds: [] },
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

/** `keepsLeftOut`: what is missing in a block that was sent back stays as it is. */
export function textReplacement(
  { markdown, blocks: sent = [], discardFormatting }: Replacement,
  keepsLeftOut = false,
): TextChange {
  const idPrefix = newIdPrefix();
  return {
    sent: markdown === undefined ? sent : toBlocks({ markdown }),
    overwrites: 'everything',
    change: (before) => {
      if (markdown === undefined) {
        const existing = blocksById(before);
        const blocks = acceptBlocks(keepsLeftOut ? withLeftOut(sent, existing) : sent, existing);
        if (!discardFormatting) requireNotesKept(before, blocks);
        return {
          blocks,
          ...differenceOf(before, blocks, (block) => JSON.stringify(block)),
          ...(discardFormatting && { dropped: referencedDrawingIds(before) }),
        };
      }
      const { blocks, endangered } = replaceWithMarkdown(before, markdown, idPrefix);
      if (!discardFormatting) {
        requireNothingLost(endangered);
        requireNotesKept(before, blocks);
      }
      return {
        blocks,
        // What has stayed is still the same object.
        ...differenceOf(before, blocks, (block) => block),
        ...(discardFormatting && { dropped: referencedDrawingIds(before) }),
      };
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
      const result = (blocks: readonly DocBlock[]) => ({ blocks, written: added, removed: [] });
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
  keepsLeftOut = false,
): TextChange {
  const idPrefix = newIdPrefix();
  return {
    sent: markdown === undefined ? sent : toBlocks({ markdown }),
    overwrites: 'blocks',
    change: (before) => {
      let written: DocBlock[] = [];
      let removed: DocBlock[] = [];
      const blocks = replaceIn(before, blockId, (block) => {
        // What is in columns is all that they have, and a text for one of them is what stands in it then.
        const isColumn = block.type === COLUMN;
        const own = isColumn ? block.children : [isPlace(block) ? block : withoutNested(block)];
        let keepsNested = !keepsLeftOut && sent[0]?.children === undefined;
        if (markdown === undefined) {
          const [first, ...others] = sent;
          const named = first ? [{ ...first, id: blockId }, ...others] : [];
          const existing = blocksById([block]);
          written = acceptBlocks(keepsLeftOut ? withLeftOut(named, existing) : named, existing);
        } else {
          const { blocks: parsed, endangered } = replaceWithMarkdown(own, markdown, idPrefix);
          if (!discardFormatting) requireNothingLost(endangered);
          written = isColumn && parsed.length > 0 ? [{ ...block, children: parsed }] : parsed;
          const [head] = parsed;
          keepsNested = head?.children.length === 0 && !isPlace(block);
          if (head && !keepsNested && !isPlace(block) && block.children.length > 0) {
            // What is nested is replaced as well, so nothing of it may disappear without a word.
            const nested = blocksToMarkdown(head.children);
            const inner = replaceWithMarkdown(block.children, nested, newIdPrefix());
            if (!discardFormatting) requireNothingLost(inner.endangered);
            // What is still there stays as it is, with everything that Markdown cannot say.
            written = [{ ...head, children: inner.blocks }, ...parsed.slice(1)];
          }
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
        if (!discardFormatting) requireNotesKept(removed, written);
        return written;
      });
      if (!blocks) throw noSuchBlock(blockId);
      return {
        blocks,
        written,
        removed,
        ...(discardFormatting && { dropped: referencedDrawingIds(removed) }),
      };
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
  overwrites: 'blocks',
  change: (before) => {
    const removed: DocBlock[] = [];
    const blocks = replaceIn(before, blockId, (block) => {
      removed.push(block);
      return [];
    });
    if (!blocks) throw noSuchBlock(blockId);
    const [only] = removed;
    const dropped = only?.type === DRAWING_BLOCK ? referencedDrawingIds(removed) : [];
    return { blocks, written: [], removed, dropped };
  },
});

export const removeBlock = (editor: Editor, id: Id, blockId: string): Promise<DocumentChange> =>
  editText(editor, id, blockRemoval(blockId));
