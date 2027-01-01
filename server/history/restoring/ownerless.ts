import type { ContentTable, WireRecords } from '@/contract';
import { adoptText, DRAWING_BLOCK, IDEA_TYPE_ID, type Id } from '@/domain';
import { newConcept } from '../../concepts/concepts';
import { ApiError } from '../../http/errors';
import { edit, type Editor } from '../../shared/edit';
import { NAMES } from '../../shared/references';
import { withIds } from '../../shared/selection';
import { findCurrentWorkspace } from '../../workspaces/workspaces';
import { hasNoOwner, isShownNowhere, ownerlessBefore } from '../ownerless';
import type { NewOwner } from './schema';

/** Gives a text or drawing that nothing leads to a place where the user finds it, as the page "Trash" does. */
export const restoreOwnerless = (editor: Editor, id: Id): Promise<NewOwner> =>
  edit(editor, async () => {
    const workspace = await findCurrentWorkspace(editor.db);
    const table = workspace && (await findOwnerless(editor.db, workspace.id, id));
    const drawing = newConcept({
      title: 'Restored drawing',
      topicIds: [],
      subpageIds: [],
      document: { blocks: [{ type: DRAWING_BLOCK, props: { drawingId: id } }] },
    });
    const owner = id.replace(/^doc_/, '');
    return {
      since: workspace ?? undefined,
      load:
        table === 'drawings'
          ? drawing.load
          : [
              withIds('concepts', [owner]),
              withIds('questions', [owner]),
              withIds('attempts', [owner]),
              withIds('practiceResults', [owner]),
              withIds('choices', [IDEA_TYPE_ID]),
            ],
      change: (copy) => {
        if (!table) {
          throw new ApiError(
            'not_found',
            `"${id}" is no text or drawing that nothing leads to. It may be shown already, belong to something in the trash, or be so new that it is still being saved`,
          );
        }
        if (table === 'drawings') {
          const concept = drawing.change(copy);
          return { type: NAMES.concepts, id: concept.id, title: concept.title };
        }
        const adopted = adoptText(copy, id);
        if (adopted.collection === 'attempts' || adopted.collection === 'practiceResults') {
          throw new ApiError(
            'forbidden',
            'This is what the user has written while he practiced. Only he can bring it back, in the app on the page "Trash"',
          );
        }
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
