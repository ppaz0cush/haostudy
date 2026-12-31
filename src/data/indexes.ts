import {
  buildAdjacency,
  indexBy,
  SUBPAGE_SCOPES,
  subpagesIn,
  type Adjacency,
  type Attempt,
  type BoardFrame,
  type BoardNode,
  type Concept,
  type Id,
  type Question,
  type QuestionReview,
  type Subpage,
  type Template,
  type Topic,
} from '@/domain';
import { memoizeLatest } from '@/shared/lib/memoize';
import { useEntities, type EntityState } from './entity-store';

/**
 * Derived lookups shared by all features. Each is rebuilt only when its collection changes, so
 * components can use them freely: `useEntities(selectAdjacency)`.
 */
const adjacency = memoizeLatest((relationships: EntityState['relationships']) =>
  buildAdjacency(relationships.values()),
);
export const selectAdjacency = (state: Pick<EntityState, 'relationships'>): Adjacency =>
  adjacency(state.relationships);

type Index<T> = ReadonlyMap<Id, readonly T[]>;

const nodesByBoard = memoizeLatest((nodes: EntityState['boardNodes']) =>
  indexBy(nodes.values(), (node) => [node.boardId]),
);
export const selectNodesByBoard = (state: EntityState): Index<BoardNode> =>
  nodesByBoard(state.boardNodes);

const framesByBoard = memoizeLatest((frames: EntityState['boardFrames']) =>
  indexBy(frames.values(), (frame) => [frame.boardId]),
);
export const selectFramesByBoard = (state: EntityState): Index<BoardFrame> =>
  framesByBoard(state.boardFrames);

const nodesByConcept = memoizeLatest((nodes: EntityState['boardNodes']) =>
  indexBy(nodes.values(), (node) => [node.conceptId]),
);
export const selectNodesByConcept = (state: EntityState): Index<BoardNode> =>
  nodesByConcept(state.boardNodes);

const questionsByConcept = memoizeLatest((questions: EntityState['questions']) =>
  indexBy(active(questions), (question) => question.conceptIds),
);
/** Archived questions are left out. */
export const selectQuestionsByConcept = (state: EntityState): Index<Question> =>
  questionsByConcept(state.questions);

const questionsByTopic = memoizeLatest((questions: EntityState['questions']) =>
  indexBy(active(questions), (question) => question.topicIds),
);
/** Archived questions are left out. */
export const selectQuestionsByTopic = (state: EntityState): Index<Question> =>
  questionsByTopic(state.questions);

const conceptsByTopic = memoizeLatest((concepts: EntityState['concepts']) =>
  indexBy(active(concepts), (concept) => concept.topicIds),
);
/** Archived concepts are left out. */
export const selectConceptsByTopic = (state: EntityState): Index<Concept> =>
  conceptsByTopic(state.concepts);

const reviewsByQuestion = memoizeLatest((reviews: EntityState['questionReviews']) =>
  indexBy(reviews.values(), (review) => [review.questionId]),
);
export const selectReviewsByQuestion = (state: EntityState): Index<QuestionReview> =>
  reviewsByQuestion(state.questionReviews);

const attemptsByQuestion = memoizeLatest((attempts: EntityState['attempts']) =>
  indexBy(attempts.values(), (attempt) => [attempt.questionId]),
);
export const selectAttemptsByQuestion = (state: EntityState): Index<Attempt> =>
  attemptsByQuestion(state.attempts);

const sortedTopics = memoizeLatest((topics: EntityState['topics']) =>
  [...topics.values()].toSorted((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
);
export const selectTopics = (state: EntityState): readonly Topic[] => sortedTopics(state.topics);

/** As the sidebar shows them: each of the first level, followed by those in it. */
const sortedSubpages = memoizeLatest((subpages: EntityState['subpages']) =>
  SUBPAGE_SCOPES.flatMap((scope) =>
    subpagesIn(subpages.values(), { scope, parentId: null }).flatMap((subpage) => [
      subpage,
      ...subpagesIn(subpages.values(), { scope, parentId: subpage.id }),
    ]),
  ),
);
export const selectSubpages = (state: EntityState): readonly Subpage[] =>
  sortedSubpages(state.subpages);

const sortedTemplates = memoizeLatest((templates: EntityState['templates']) =>
  [...templates.values()].toSorted((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
);
export const selectTemplates = (state: EntityState): readonly Template[] =>
  sortedTemplates(state.templates);

const sortedTypes = memoizeLatest((types: EntityState['relationshipTypes']) =>
  [...types.values()].toSorted((a, b) => a.order - b.order),
);
export const selectRelationshipTypes = (state: EntityState) => sortedTypes(state.relationshipTypes);

function active<T extends { archivedAt: string | null }>(entities: ReadonlyMap<Id, T>): T[] {
  return [...entities.values()].filter((entity) => entity.archivedAt === null);
}

export const useConcept = (id: Id | null | undefined): Concept | undefined =>
  useEntities((state) => (id ? state.concepts.get(id) : undefined));

export const useQuestion = (id: Id | null | undefined): Question | undefined =>
  useEntities((state) => (id ? state.questions.get(id) : undefined));
