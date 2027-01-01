import { create } from 'zustand';
import type { TableName } from '@/contract';
import {
  conceptLinksIn,
  conceptsOnDrawing,
  isSame,
  referencedDrawingIds,
  type Concept,
  type Drawing,
  type RichDocument,
} from '@/domain';
import type { UnsavedChange } from './gateway/types';

/** Goes up when the links between pages may have changed, so that whoever shows them asks again. */
export const useMentionsVersion = create<number>()(() => 0);
const ask = () => useMentionsVersion.setState((version) => version + 1, true);

/** After this tab has saved something. Most of what is written changes no link, and nobody has to ask again for it. */
export function noteSaved(changes: readonly UnsavedChange[]): void {
  if (
    changes.some(({ table, value, base }) => !isSame(linking(table, value), linking(table, base)))
  )
    ask();
}

/** After somebody else has saved something. Texts that this tab does not show come without their content. */
export function noteReceived(changes: readonly { table: TableName }[]): void {
  if (changes.some(({ table }) => LINKING.includes(table))) ask();
}

const LINKING: readonly TableName[] = ['documents', 'drawings', 'concepts'];

/** The part of a record that decides what is mentioned where: the links of a text or drawing, and whose text it is. */
function linking(table: TableName, record: object | null | undefined): unknown {
  if (!record) return null;
  if (table === 'documents') {
    const { blocks } = record as RichDocument;
    const links = [...conceptLinksIn(blocks), ...referencedDrawingIds(blocks)];
    return links.length > 0 ? links : null;
  }
  if (table === 'drawings') {
    const { content } = record as Drawing;
    // A page also says what kind of drawing it has, so a new one counts as well.
    return [content.format, ...conceptsOnDrawing(content)];
  }
  return table === 'concepts' ? (record as Concept).documentId : null;
}
