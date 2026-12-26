import { create } from 'zustand';
import type { Mention, TableName } from '@/contract';
import { linksIn, type Concept, type Id, type Question, type RichDocument } from '@/domain';
import { handOverInput } from '@/shared/lib/waiting-input';
import type { UnsavedChange } from './gateway/types';
import { isSame } from './merge';
import { getGateway, persistence, useSaveStatus } from './persistence';

export type { Mention } from '@/contract';

/** What links to a concept or question. Only the server has all texts, so whatever was written has to be there first. */
export async function findMentions(id: Id): Promise<Mention[]> {
  handOverInput();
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

const LINKING: readonly TableName[] = ['documents', 'concepts', 'questions'];

/** The part of a record that decides what is mentioned where: the links of a text, and whose text it is. */
function linking(table: TableName, record: object | null | undefined): unknown {
  if (!record) return null;
  if (table === 'documents') {
    const links = linksIn((record as RichDocument).blocks);
    return links.length > 0 ? links : null;
  }
  if (table === 'concepts') return (record as Concept).documentId;
  if (table === 'questions') return (record as Question).answerDocumentId;
  return null;
}
