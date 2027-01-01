import type {
  Attempt,
  Board,
  BoardFrame,
  BoardNode,
  Choice,
  Concept,
  Field,
  Folder,
  Id,
  PracticeResult,
  Question,
  QuestionReview,
  Relationship,
  RelationshipType,
  SavedView,
  Subpage,
  TableView,
  Template,
  Topic,
} from './entities';

/** Every metadata collection. Documents, drawings and attachments are loaded on demand instead. */
export interface Collections {
  topics: Topic;
  subpages: Subpage;
  concepts: Concept;
  relationshipTypes: RelationshipType;
  relationships: Relationship;
  boards: Board;
  boardFrames: BoardFrame;
  boardNodes: BoardNode;
  questions: Question;
  questionReviews: QuestionReview;
  attempts: Attempt;
  savedViews: SavedView;
  templates: Template;
  fields: Field;
  choices: Choice;
  folders: Folder;
  tableViews: TableView;
  practiceResults: PracticeResult;
}

export type CollectionName = keyof Collections;

export const COLLECTION_NAMES = [
  'topics',
  'subpages',
  'concepts',
  'relationshipTypes',
  'relationships',
  'boards',
  'boardFrames',
  'boardNodes',
  'questions',
  'questionReviews',
  'attempts',
  'savedViews',
  'templates',
  'fields',
  'choices',
  'folders',
  'tableViews',
  'practiceResults',
] as const satisfies readonly CollectionName[];

/** What has become of a record. */
export type EntityChange = {
  [K in CollectionName]: {
    collection: K;
    id: Id;
    before: Collections[K] | undefined;
    after: Collections[K] | undefined;
  };
}[CollectionName];

/**
 * The port domain operations work against. The data layer implements it, applies all writes
 * atomically, and derives undo and persistence from them.
 */
export interface Tx {
  get<K extends CollectionName>(collection: K, id: Id): Collections[K] | undefined;
  list<K extends CollectionName>(collection: K): Collections[K][];
  put<K extends CollectionName>(collection: K, entity: Collections[K]): void;
  update<K extends CollectionName>(collection: K, id: Id, patch: Partial<Collections[K]>): void;
  remove(collection: CollectionName, id: Id): void;
  /** What a topic was in that does not exist any more, as far as that is known. What was filed under it belongs there then. */
  parentOfDeleted?: (topicId: Id) => Id | null | undefined;
}
