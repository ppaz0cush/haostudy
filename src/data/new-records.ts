import {
  CONFIDENCE_LEVELS,
  createBoard,
  createConcept,
  createQuestion,
  PRIORITIES,
  STATUSES,
  type Board,
  type Concept,
  type ConceptDraft,
  type Id,
  type Question,
  type QuestionDraft,
  type SubpageScope,
  type Tx,
} from '@/domain';
import { createPersistedStore, inParts, z } from '@/shared/lib/persisted-store';

export interface NewRecordDefaults {
  concepts: Pick<Concept, 'status' | 'priority' | 'topicIds'>;
  questions: Pick<Question, 'status' | 'priority' | 'confidence' | 'topicIds'>;
  boards: Pick<Board, 'priority' | 'topicIds'>;
}

const status = z.enum(STATUSES);
const priority = z.enum(PRIORITIES);
const topicIds = z.array(z.string());

/** What the user wants new records to begin with. The user decided to keep it in this browser only. */
export const useNewRecordDefaults = createPersistedStore<NewRecordDefaults>(
  'new-record-defaults',
  {
    concepts: inParts<NewRecordDefaults['concepts']>(
      { status, priority, topicIds },
      { status: 'new', priority: 'low', topicIds: [] },
    ),
    questions: inParts<NewRecordDefaults['questions']>(
      { status, priority, confidence: z.literal(CONFIDENCE_LEVELS).nullable(), topicIds },
      { status: 'new', priority: 'medium', confidence: null, topicIds: [] },
    ),
    boards: inParts<NewRecordDefaults['boards']>(
      { priority, topicIds },
      { priority: 'low', topicIds: [] },
    ),
  },
  // Otherwise a tab that was open before would bring back the old ones with its next change.
  { syncTabs: true },
);

export const setNewRecordDefaults = <S extends SubpageScope>(
  scope: S,
  patch: Partial<NewRecordDefaults[S]>,
): void => useNewRecordDefaults.setState((state) => ({ [scope]: { ...state[scope], ...patch } }));

/** Topics that come from where something is created win. A default topic can have been deleted since. */
const topicsFor = (tx: Tx, given: readonly Id[] | undefined, scope: SubpageScope): readonly Id[] =>
  given?.length
    ? given
    : useNewRecordDefaults.getState()[scope].topicIds.filter((id) => tx.get('topics', id));

/** For everything that the user creates in the app. Copies and what is restored keep their own values. */
export const createNewConcept = (tx: Tx, draft: ConceptDraft): Concept =>
  createConcept(tx, {
    ...useNewRecordDefaults.getState().concepts,
    ...draft,
    topicIds: topicsFor(tx, draft.topicIds, 'concepts'),
  });

export const createNewQuestion = (tx: Tx, draft: QuestionDraft): Question =>
  createQuestion(tx, {
    ...useNewRecordDefaults.getState().questions,
    ...draft,
    topicIds: topicsFor(tx, draft.topicIds, 'questions'),
  });

export const createNewBoard = (
  tx: Tx,
  draft: Parameters<typeof createBoard>[1],
  concepts?: Parameters<typeof createBoard>[2],
): Board =>
  createBoard(
    tx,
    {
      ...useNewRecordDefaults.getState().boards,
      ...draft,
      topicIds: topicsFor(tx, draft.topicIds, 'boards'),
    },
    concepts,
  );
