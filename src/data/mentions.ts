import { create } from 'zustand';
import type { Mention, TableName } from '@/contract';
import {
  conceptLinksIn,
  conceptsOnDrawing,
  isSame,
  linksIn,
  linksInDrawing,
  referencedDrawingIds,
  type Concept,
  type Drawing,
  type Id,
  type Question,
  type RichDocument,
} from '@/domain';
import { IS_NEW } from '@/shared/config/space';
import type { UnsavedChange } from './gateway/types';
import { getGateway, persistence, useSaveStatus } from './persistence';

export type { Mention } from '@/contract';

/** What links to a concept or question. Only the server has all texts, so whatever was written has to be there first. */
export async function findMentions(id: Id): Promise<Mention[]> {
  // While saving fails, trying again would only take time.
  if (useSaveStatus.getState().phase !== 'error') await persistence.flush();
  return getGateway().findMentions(id);
}

/** Goes up when the links between texts may have changed, so that whoever shows them asks again. */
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

const LINKING: readonly TableName[] = ['documents', 'drawings', 'concepts', 'questions', 'boards'];

/** The part of a record that decides what is mentioned where: the links of a text or drawing, and whose text it is. */
function linking(table: TableName, record: object | null | undefined): unknown {
  if (!record) return null;
  if (table === 'documents') {
    const { blocks } = record as RichDocument;
    const links = IS_NEW
      ? [...conceptLinksIn(blocks), ...referencedDrawingIds(blocks)]
      : linksIn(blocks);
    return links.length > 0 ? links : null;
  }
  if (table === 'drawings') {
    const { content } = record as Drawing;
    // In Tech and Life, its page also says what kind of drawing it has, so a new one counts as well.
    if (IS_NEW) return [content.format, ...conceptsOnDrawing(content)];
    const links = linksInDrawing(JSON.stringify(content.scene));
    return links.length > 0 ? links : null;
  }
  // A board that is there or not makes a difference, whatever is drawn on it.
  if (table === 'boards') return true;
  if (table === 'concepts') return (record as Concept).documentId;
  if (table === 'questions') return (record as Question).answerDocumentId;
  return null;
}
