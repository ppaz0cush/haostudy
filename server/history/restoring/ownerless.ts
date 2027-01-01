import type { ContentTable, WireRecords } from '@/contract';
import { adoptText, createConcept, createId, DRAWING_BLOCK, IDEA_TYPE_ID, type Id } from '@/domain';
import { loadShown, writeText } from '../../documents/text';
import { ApiError } from '../../http/errors';
import { edit, type Editor } from '../../shared/edit';
import { withNames } from '../../shared/names';
import { NAMES } from '../../shared/references';
import { none, withIds } from '../../shared/selection';
import { findCurrentWorkspace } from '../../workspaces/workspaces';
import { hasNoOwner, isShownNowhere, ownerlessBefore } from '../ownerless';
import type { NewOwner } from './schema';

const DRAWING = 'Restored drawing';

/** Gives a text or drawing that nothing leads to a place where the user finds it, as the page "Trash" does. */
export const restoreOwnerless = (editor: Editor, id: Id): Promise<NewOwner> =>
  edit(editor, async () => {
    const workspace = await findCurrentWorkspace(editor.db);
    const table = workspace && (await findOwnerless(editor.db, workspace.id, id));
    const owner = id.replace(/^doc_/, '');
    return {
      since: workspace ?? undefined,
      load: [
        // There can be some from before, and the new one gets the next number.
        withNames('concepts', [DRAWING, 'Restored text'], { numbered: true }),
        withIds('choices', [IDEA_TYPE_ID]),
        ...(table === 'drawings'
          ? [none('documents'), ...loadShown({ fileIds: [], drawingIds: [id] })]
          : [withIds('concepts', [owner])]),
      ],
      change: (copy) => {
        if (!table) {
          throw new ApiError(
            'not_found',
            `"${id}" is no text or drawing that nothing leads to. It may be shown already, belong to something in the trash, or be so new that it is still being saved`,
          );
        }
        if (table === 'drawings') {
          const { id: conceptId, title } = createConcept(copy, { title: DRAWING });
          const block = { id: createId('blk'), type: DRAWING_BLOCK, props: { drawingId: id } };
          const blocks = [{ ...block, children: [] }];
          writeText(copy, { owner: { table: 'concepts', id: conceptId }, blocks });
          return { type: NAMES.concepts, id: conceptId, title };
        }
        const adopted = adoptText(copy, id);
        const { title } = copy.get(adopted.collection, adopted.id) as WireRecords['concepts'];
        return { type: NAMES[adopted.collection], id: adopted.id, title };
      },
    };
  });

const findOwnerless = (
  db: D1Database,
  workspaceId: string,
  id: Id,
): Promise<ContentTable | null> => {
  const find = (table: ContentTable, condition: string) =>
    `SELECT '${table}' AS "table" FROM ${table} t
     WHERE t.workspace_id = ?1 AND t.id = ?2 AND t.updated_at < ?3 AND ${condition}`;
  return db
    .prepare(`${find('documents', hasNoOwner())} UNION ALL ${find('drawings', isShownNowhere())}`)
    .bind(workspaceId, id, ownerlessBefore())
    .first<ContentTable>('table');
};
