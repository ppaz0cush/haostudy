import { recordResult, type Id, type Rating } from '@/domain';
import { edit, type Editor } from '../shared/edit';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { readRecord } from '../shared/read';
import { belongsTo, select } from '../shared/selection';
import { ofRecord, type RecordStep } from '../shared/steps';
import { toResult, type ResultAnswer } from './schema';

const resultsOf = (conceptIds: readonly Id[]) =>
  belongsTo(conceptIds, 'practice_results_by_concept');

/** The latest first. */
export async function listResults(
  db: D1Database,
  conceptId: Id,
  page: PageRequest,
): Promise<Page<ResultAnswer>> {
  await readRecord(db, 'concepts', conceptId);
  return listPage(db, {
    ...page,
    table: 'practiceResults',
    conditions: [resultsOf([conceptId])],
    order: 't.practiced_at DESC, t.id',
    convert: toResult,
  });
}

export const newResult = (
  conceptId: Id,
  rating: Rating,
): RecordStep<'concepts', ResultAnswer> => ({
  table: 'concepts',
  id: conceptId,
  // The concept counts all of them again.
  load: [select('practiceResults', resultsOf([conceptId]))],
  change: (copy) => toResult(copy.found('practiceResults', recordResult(copy, conceptId, rating)!)),
});

export const addResult = (editor: Editor, conceptId: Id, rating: Rating): Promise<ResultAnswer> =>
  edit(editor, ofRecord(newResult(conceptId, rating)));
