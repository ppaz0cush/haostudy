import type { ContentTable, PageChoice, WireRecords } from '@/contract';
import { nowIso, type DocBlock, type Id, type IsoDateTime } from '@/domain';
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
): Promise<RestoredVersion> {
  const { documentId } = await findText(editor.db, given);
  const { blocks } = await findVersion(editor.db, 'documents', documentId, revision);
  const { change, ...text } = textBack(editor, given, blocks, seen);
  return edit(editor, { ...text, change: (copy) => change(copy).restored });
}

/**
 * The same with each drawing of the page as it was at that time, in one step. A drawing that is gone stays away, and one of which that moment is not kept gets the nearest one
 * (`findDrawingsThen`). An AI never changes a drawing, so it only has `restoreText`.
 */
export const restorePage = (
  editor: Editor,
  given: Id,
  { revision, version: seen, drawings: chosen }: PageChoice,
): Promise<RestoredPage> =>
  edit(editor, async (): Promise<Edit<RestoredPage>> => {
    const { db } = editor;
    const since = (await findCurrentWorkspace(db)) ?? undefined;
    const workspaceId = since?.id ?? '';
    const { documentId } = await findText(db, given);
    const earlier =
      revision === undefined ? null : await findVersion(db, 'documents', documentId, revision);
    const wanted: readonly { id: Id; revision: number | null; drawnAt?: IsoDateTime }[] =
      chosen ?? (await findDrawingsThen(db, workspaceId, documentId, revision!));
    const drawings: { then: WireRecords['drawings']; drawnAt: IsoDateTime | undefined }[] = [];
    for (const { id, revision: drawn, drawnAt } of wanted) {
      if (drawn === null) continue;
      const then = await readEarlier(db, workspaceId, 'drawings', id, drawn);
      drawings.push({ then, drawnAt });
    }
    const ids = drawings.map(({ then }) => then.id);
    const present = await readRevisions(db, workspaceId, ids);
    const text = textBack(editor, given, earlier?.blocks ?? null, seen);
    return {
      ...text,
      since,
      load: [...text.load, withIds('drawings', ids), pictureOf(ids)],
      change: (copy) => {
        const replaced = drawings.flatMap(({ then, drawnAt }) => {
          const { id } = then;
          const now = copy.get('drawings', id);
          const replacedRevision = present.get(id);
          if (!now || replacedRevision === undefined) return [];
          requireVersion(now.updatedAt, drawnAt);
          if (!putDrawingBack(copy, then)) return [];
          const { updatedAt } = copy.get('drawings', id)!;
          return [{ id, revision: replacedRevision, drawnAt: updatedAt }];
        });
        const { restored, before } = text.change(copy);
        const isSame = before === null && replaced.length === 0;
        return {
          ...restored,
          undo: isSame
            ? null
            : {
                ...(before !== null && { revision: before, version: restored.version }),
                drawings: replaced,
              },
        };
      },
    };
  });

/** What the present states of these drawings will be called in the history. */
async function readRevisions(
  db: D1Database,
  workspaceId: string,
  ids: readonly Id[],
): Promise<Map<Id, number>> {
  const { results } = await db
    .prepare(
      `SELECT id, revision FROM drawings
       WHERE workspace_id = ?1 AND id IN (SELECT value FROM json_each(?2))`,
    )
    .bind(workspaceId, JSON.stringify(ids))
    .all<{ id: Id; revision: number }>();
  return new Map(results.map(({ id, revision }) => [id, revision]));
}

/** `before` is the version of the text that was replaced. Null when there was none, or the same. */
function textBack(
  editor: Editor,
  given: Id,
  /** As they are stored. Null: the text stays as it is. */
  earlier: string | null,
  seen: string | undefined,
): Edit<{ restored: RestoredVersion; before: number | null }> {
  const blocks = earlier === null ? null : (JSON.parse(earlier) as DocBlock[]);
  const { load, change } = textEdit(editor, given, [
    {
      isEarlier: true,
      change: (present) => ({ blocks: blocks ?? present, written: [], removed: [] }),
    },
  ]);
  return {
    keepsVersion: true,
    load,
    change: (copy) => {
      const versions = new Map(
        copy.list('documents').map(({ id }) => [id, copy.found('documents', id).version]),
      );
      const { id, version, owner } = change(copy);
      const present = versions.get(id);
      requireVersion(present ?? '', seen);
      if (!owner) {
        throw new ApiError(
          'inconsistent',
          'Nothing that exists has this text. First restore what it belongs to from the trash, or, if it belongs to nothing any more, the text itself without a revision',
        );
      }
      const { table, id: ownerId, title } = owner;
      return {
        restored: { id, version, owner: { type: NAMES[table], id: ownerId, title } },
        // The version of a text begins with its revision.
        before: present === undefined || present === version ? null : Number.parseInt(present, 10),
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

/** Its picture shows the present one, so it goes: a browser makes a new one. False when the drawing is like that already. */
function putDrawingBack(
  copy: WorkingCopy,
  { id, content, plainText }: Pick<WireRecords['drawings'], 'id' | 'content' | 'plainText'>,
): boolean {
  const present = copy.get('drawings', id);
  if (!present || present.content === content) return false;
  copy.update('drawings', id, { content, plainText, preview: null, updatedAt: nowIso() });
  if (present.preview) copy.remove('attachments', present.preview.attachmentId);
  return true;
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
    load: [pictureOf([id])],
    change: (copy) => {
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
