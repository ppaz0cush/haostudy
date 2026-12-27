import { createId, nowIso, type DrawingContent, type Id } from '@/domain';
import { textAddition, textEdit } from '../documents/documents';
import { ApiError } from '../http/errors';
import { NAMES } from '../shared/references';
import { CURRENT_WORKSPACE, isOneOf, select } from '../shared/selection';
import { edit, editRecord, type Editor } from '../shared/edit';
import type { RecordStep, Step } from '../shared/steps';
import type { WorkingCopy } from '../shared/working-copy';
import { changeContent } from './excalidraw/change';
import { describeElements } from './excalidraw/describe';
import { EMPTY_DRAWING } from './excalidraw/scene';
import type { DrawingAdded, DrawingChange, ElementsAnswer, NewDrawing } from './schema';

/** Only a browser can make a picture. Until one has done it, there is none, so that nobody sees an old one. */
const NO_PICTURE = null;

/** For a larger one, a request would take longer than it may. It has about 110 shapes with words. */
const LARGEST = 200_000;

const toRecord = (content: DrawingContent) => ({
  content: JSON.stringify(content),
  plainText: content.plainText,
  preview: NO_PICTURE,
  updatedAt: nowIso(),
});

/** It is saved together with the text that shows it, so that none is there without the other. */
export function newDrawing(
  editor: Editor,
  { into, after, caption = '', elements, direction }: NewDrawing,
): Step<DrawingAdded> {
  const id = createId('drw');
  const content = changeContent(EMPTY_DRAWING, { elements, direction });
  const { load, change } = textEdit(editor, into, [
    textAddition({ blocks: [{ type: 'drawing', props: { drawingId: id, caption } }], after }),
  ]);
  return {
    load,
    change: (copy) => {
      const record = toRecord(content);
      // First, because a text cannot show what does not exist.
      copy.put('drawings', { id, ...record, conflicts: '[]', createdAt: record.updatedAt });
      const { id: documentId, version: documentVersion, owner } = change(copy);
      return {
        ...answerWith(copy, id, content),
        documentId,
        documentVersion,
        shownIn: owner && { type: NAMES[owner.table], id: owner.id, title: owner.title },
      };
    },
  };
}

export const drawingChange = (
  id: Id,
  sent: DrawingChange,
): RecordStep<'drawings', ElementsAnswer> => ({
  table: 'drawings',
  id,
  load: [
    select(
      'attachments',
      isOneOf('t.id', {
        select: `SELECT preview ->> 'attachmentId' FROM drawings WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ?`,
        values: [id],
      }),
    ),
    select(
      'attempts',
      isOneOf('t.document_id', {
        select: `SELECT id FROM documents WHERE workspace_id = ${CURRENT_WORKSPACE} AND instr(blocks, ?) > 0`,
        values: [`"${id}"`],
      }),
    ),
  ],
  change: (copy, { content: stored, preview }) => {
    if (copy.list('attempts').length > 0) {
      throw new ApiError(
        'forbidden',
        'This drawing is part of an attempt of the user, which shows what they knew that day. It can only be read',
      );
    }
    if (stored.length > LARGEST) {
      throw new ApiError(
        'too_large',
        'This drawing is so large that only the user can change it in the app. You can read it, and make a new one beside it',
      );
    }
    const before = JSON.parse(stored) as DrawingContent;
    const content = changeContent(before, sent);
    if (content !== before) {
      copy.update('drawings', id, toRecord(content));
      if (preview) copy.remove('attachments', preview.attachmentId);
    }
    return answerWith(copy, id, content);
  },
});

export const addDrawing = (editor: Editor, drawing: NewDrawing): Promise<DrawingAdded> =>
  edit(editor, newDrawing(editor, drawing));

export const changeDrawing = (
  editor: Editor,
  id: Id,
  sent: DrawingChange,
): Promise<ElementsAnswer> => editRecord(editor, drawingChange(id, sent));

const answerWith = (copy: WorkingCopy, id: Id, content: DrawingContent): ElementsAnswer => ({
  id,
  version: copy.found('drawings', id).version,
  elements: describeElements(content),
});
