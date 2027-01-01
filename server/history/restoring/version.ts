import type { ContentTable, WireRecords } from '@/contract';
import { nowIso, type DocBlock, type Id } from '@/domain';
import { textEdit } from '../../documents/documents';
import { findText } from '../../documents/read';
import { ApiError } from '../../http/errors';
import { edit, editRecord, type Edit, type Editor } from '../../shared/edit';
import { NAMES } from '../../shared/references';
import { CURRENT_WORKSPACE, isOneOf, select, withIds } from '../../shared/selection';
import { requireVersion } from '../../shared/steps';
import type { WorkingCopy } from '../../shared/working-copy';
import { findCurrentWorkspace } from '../../workspaces/workspaces';
import { findDrawingsThen } from '../drawings-then';
import { readEarlier, readVersions } from '../records';
import type { RestoredPage, RestoredVersion } from './schema';

/** Puts an earlier version of a text in place of the present one, which becomes a version itself. `seen` is the present one that the caller has read. */
export async function restoreText(
  editor: Editor,
  given: Id,
  revision: number,
  seen?: string,
): Promise<RestoredPage> {
  const { documentId } = await findText(editor.db, given);
  const { blocks } = await findVersion(editor.db, 'documents', documentId, revision);
  return edit(editor, textBack(editor, documentId, JSON.parse(blocks) as DocBlock[], seen));
}

/**
 * The same with each drawing of the page as it was at that time, in one step. All that it replaces become versions of the same moment, so going back to the text from before brings its
 * drawings back as well. A drawing that is gone stays away, and one of which that moment is not kept gets the nearest one (`findDrawingsThen`). An AI never changes a drawing, so it only has `restoreText`.
 */
export const restorePage = (
  editor: Editor,
  given: Id,
  revision: number,
): Promise<RestoredPage> =>
  edit(editor, async (): Promise<Edit<RestoredPage>> => {
    const { db } = editor;
    const since = (await findCurrentWorkspace(db)) ?? undefined;
    const { documentId } = await findText(db, given);
    const { blocks } = await findVersion(db, 'documents', documentId, revision);
    const workspaceId = since?.id ?? '';
    const then = await findDrawingsThen(db, workspaceId, documentId, revision);
    const drawings: WireRecords['drawings'][] = [];
    for (const { id, revision: drawn } of then) {
      if (drawn !== null) drawings.push(await readEarlier(db, workspaceId, 'drawings', id, drawn));
    }
    const text = textBack(editor, documentId, JSON.parse(blocks) as DocBlock[]);
    const ids = drawings.map(({ id }) => id);
    return {
      ...text,
      since,
      load: [...text.load, withIds('drawings', ids), pictureOf(ids)],
      change: (copy) => {
        for (const drawing of drawings) putDrawingBack(copy, drawing);
        return text.change(copy);
      },
    };
  });

function textBack(
  editor: Editor,
  documentId: Id,
  blocks: readonly DocBlock[],
  seen?: string,
): Edit<RestoredPage> {
  const { load, change } = textEdit(editor, documentId, [
    { isEarlier: true, change: () => ({ blocks, written: [], removed: [] }) },
  ]);
  return {
    keepsVersion: true,
    load,
    change: (copy) => {
      const present = copy.get('documents', documentId) && copy.found('documents', documentId);
      if (seen !== undefined) requireVersion(present?.version ?? '', seen);
      const { id, version, owner } = change(copy);
      if (!owner) {
        throw new ApiError(
          'inconsistent',
          'Nothing that exists has this text. First restore what it belongs to from the trash, or, if it belongs to nothing any more, the text itself without a revision',
        );
      }
      const { table, id: ownerId, title } = owner;
      return {
        id,
        version,
        owner: { type: NAMES[table], id: ownerId, title },
        // With the same text as before, no version of it was made.
        before: present && present.version !== version ? Number.parseInt(present.version, 10) : null,
      };
    },
  };
}

/** The stored pictures of these drawings. */
const pictureOf = (drawingIds: readonly Id[]) =>
  select(
    'attachments',
    isOneOf('t.id', {
      select: `SELECT preview ->> 'attachmentId' FROM drawings WHERE workspace_id = ${CURRENT_WORKSPACE} AND id IN (SELECT value FROM json_each(?))`,
      values: [JSON.stringify(drawingIds)],
    }),
  );

/** Its picture shows the present one, so it goes: a browser makes a new one. */
function putDrawingBack(
  copy: WorkingCopy,
  { id, content, plainText }: Pick<WireRecords['drawings'], 'id' | 'content' | 'plainText'>,
): void {
  const present = copy.get('drawings', id);
  if (!present || present.content === content) return;
  copy.update('drawings', id, { content, plainText, preview: null, updatedAt: nowIso() });
  if (present.preview) copy.remove('attachments', present.preview.attachmentId);
}

/** The same as `restoreText` for a drawing. */
export async function restoreDrawing(
  editor: Editor,
  id: Id,
  revision: number,
  seen?: string,
): Promise<RestoredVersion> {
  const { content, plainText } = await findVersion(editor.db, 'drawings', id, revision);
  return editRecord(editor, {
    table: 'drawings',
    id,
    keepsVersion: true,
    load: [
      pictureOf([id]),
      select(
        'attempts',
        isOneOf('t.document_id', {
          select: `SELECT id FROM documents WHERE workspace_id = ${CURRENT_WORKSPACE} AND instr(blocks, ?) > 0`,
          values: [`"${id}"`],
        }),
      ),
    ],
    change: (copy) => {
      if (copy.list('attempts').length > 0) {
        throw new ApiError(
          'forbidden',
          'This drawing is part of an attempt of the user, which shows what they knew that day. It can only be read',
        );
      }
      requireVersion(copy.found('drawings', id).version, seen);
      putDrawingBack(copy, { id, content, plainText });
      return { id, version: copy.found('drawings', id).version, owner: null };
    },
  });
}

async function findVersion<K extends ContentTable>(
  db: D1Database,
  table: K,
  id: Id,
  revision: number,
): Promise<WireRecords[K]> {
  const workspace = await findCurrentWorkspace(db);
  const { current, earlier } = await readVersions(db, workspace?.id ?? '', table, id);
  if (current?.revision === revision) {
    throw new ApiError('bad_request', 'revision: this is the present version already');
  }
  if (!workspace || !earlier.some((version) => version.revision === revision)) {
    throw new ApiError(
      'not_found',
      `revision: ${revision} is none of the earlier versions of the ${NAMES[table]} "${id}". Its history lists those that are kept, apart from the changes of fields`,
    );
  }
  return readEarlier(db, workspace.id, table, id, revision);
}
