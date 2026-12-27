import type { ContentTable, WireRecords } from '@/contract';
import { nowIso, type DocBlock, type Id } from '@/domain';
import { textEdit } from '../../documents/documents';
import { findText } from '../../documents/read';
import { ApiError } from '../../http/errors';
import { edit, editRecord, type Editor } from '../../shared/edit';
import { NAMES } from '../../shared/references';
import { CURRENT_WORKSPACE, isOneOf, select } from '../../shared/selection';
import { requireVersion } from '../../shared/steps';
import { findCurrentWorkspace } from '../../workspaces/workspaces';
import { readEarlier, readVersions } from '../records';
import type { RestoredVersion } from './schema';

/** Puts an earlier version of a text in place of the present one, which becomes a version itself. `seen` is the present one that the caller has read. */
export async function restoreText(
  editor: Editor,
  given: Id,
  revision: number,
  seen?: string,
): Promise<RestoredVersion> {
  const { documentId } = await findText(editor.db, given);
  const { blocks: written } = await findVersion(editor.db, 'documents', documentId, revision);
  const blocks = JSON.parse(written) as DocBlock[];
  const { load, change } = textEdit(editor, documentId, [
    { isEarlier: true, change: () => ({ blocks, written: [], removed: [] }) },
  ]);
  return edit(editor, {
    keepsVersion: true,
    load,
    change: (copy) => {
      requireVersion(copy.found('documents', documentId).version, seen);
      const { id, version, owner } = change(copy);
      if (!owner) {
        throw new ApiError(
          'inconsistent',
          'Nothing that exists has this text. First restore what it belongs to from the trash, or, if it belongs to nothing any more, the text itself without a revision',
        );
      }
      const { table, id: ownerId, title } = owner;
      return { id, version, owner: { type: NAMES[table], id: ownerId, title } };
    },
  });
}

/** The same for a drawing. Its picture shows the present one, so it goes: a browser makes a new one. */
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
    change: (copy, present) => {
      if (copy.list('attempts').length > 0) {
        throw new ApiError(
          'forbidden',
          'This drawing is part of an attempt of the user, which shows what they knew that day. It can only be read',
        );
      }
      requireVersion(copy.found('drawings', id).version, seen);
      if (content !== present.content) {
        copy.update('drawings', id, { content, plainText, preview: null, updatedAt: nowIso() });
        if (present.preview) copy.remove('attachments', present.preview.attachmentId);
      }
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
