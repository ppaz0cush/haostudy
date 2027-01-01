import {
  correctPracticedAt,
  correctResult,
  findPracticedProblem,
  isLastResult,
  recordResult,
  takeBackResult,
  type Id,
} from '@/domain';
import { ApiError } from '../http/errors';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { readRecord } from '../shared/read';
import {
  belongsTo,
  CURRENT_WORKSPACE,
  isOneOf,
  select,
  type Selection,
  type Subquery,
} from '../shared/selection';
import { ofRecord, type RecordStep } from '../shared/steps';
import type { WorkingCopy } from '../shared/working-copy';
import { toResult, type NewResult, type ResultAnswer, type ResultChange } from './schema';

const resultsOf = (conceptIds: readonly Id[] | Subquery) =>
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

const PROBLEMS = {
  invalid: 'has to be a date such as "2026-12-20T17:05:12.000Z"',
  future: 'must not be in the future',
  overtaken:
    'has to be later than the result before it, because each result begins from what the one before said',
};

/** Corrects the last result of its concept. */
function correct(copy: WorkingCopy, id: Id, { rating, practicedAt }: ResultChange): void {
  const before = copy.get('practiceResults', id)!;
  if (rating && rating !== before.rating) correctResult(copy, id, rating);
  const at = practicedAt && new Date(practicedAt).toISOString();
  if (!at || at === before.practicedAt) return;
  const problem = findPracticedProblem(copy.list('practiceResults'), before, at);
  if (problem) throw new ApiError('bad_request', `body.practicedAt: ${PROBLEMS[problem]}`);
  correctPracticedAt(copy, id, at);
}

export const newResult = (
  conceptId: Id,
  { rating, practicedAt }: NewResult,
): RecordStep<'concepts', ResultAnswer> => ({
  table: 'concepts',
  id: conceptId,
  // The concept counts all of them again.
  load: [select('practiceResults', resultsOf([conceptId]))],
  change: (copy) => {
    const id = recordResult(copy, conceptId, rating)!;
    correct(copy, id, { practicedAt });
    return toResult(copy.found('practiceResults', id));
  },
});

export const addResult = (editor: Editor, conceptId: Id, draft: NewResult): Promise<ResultAnswer> =>
  edit(editor, ofRecord(newResult(conceptId, draft)));

/** The concepts that these results belong to, with all of their results: each says what was before it. */
function besides(ids: readonly Id[]): Selection[] {
  const isGiven = isOneOf('p.id', ids);
  const conceptIds: Subquery = {
    select: `SELECT p.concept_id FROM practice_results p WHERE p.workspace_id = ${CURRENT_WORKSPACE} AND ${isGiven.sql}`,
    values: isGiven.values,
  };
  return [
    select('practiceResults', resultsOf(conceptIds)),
    select('concepts', isOneOf('t.id', conceptIds)),
  ];
}

export const resultChange = (
  id: Id,
  change: ResultChange,
): RecordStep<'practiceResults', ResultAnswer> => ({
  table: 'practiceResults',
  id,
  load: besides([id]),
  change: (copy, result) => {
    if (!isLastResult(copy, result)) {
      throw new ApiError(
        'inconsistent',
        'Only the last result of a concept can be corrected, because the next one began from it. One that should not be there at all can be taken back: DELETE /results/{id}',
      );
    }
    correct(copy, id, change);
    return toResult(copy.found('practiceResults', id));
  },
});

export const changeResult = (editor: Editor, id: Id, change: ResultChange): Promise<ResultAnswer> =>
  editRecord(editor, resultChange(id, change));

/** As if they had never been. */
export const removalOfResults = (ids: readonly Id[]): Removal => ({
  load: besides(ids),
  change: (copy) => {
    for (const id of ids) takeBackResult(copy, id);
  },
});

export const removeResult = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'practiceResults', id, removalOfResults([id]));
