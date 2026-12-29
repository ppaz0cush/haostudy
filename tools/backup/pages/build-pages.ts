import {
  confidenceLabel,
  connectionPhrase,
  drawingOf,
  linksInDrawing,
  type Attempt,
  type Board,
  type Concept,
  type ExternalReference,
  type Id,
  type Question,
  type Relationship,
  type RelationshipType,
} from '@/domain';
import type { WorkspaceSnapshot } from '@/contract';
import { plural } from '@/shared/lib/format';
import { createNames } from './file-names.ts';
import type { Item, Page } from './page.ts';

export const INDEX_PATH = 'index';

const MAIN_PAGES = { concepts: 'Knowledge', questions: 'Questions', boards: 'Boards' } as const;

const isOn =
  (id: Id) =>
  ({ subpageIds }: { subpageIds: readonly Id[] }) =>
    subpageIds.includes(id);

/** Pages for everything that has a text. `about` says on the first page what this is. */
export function buildPages(snapshot: WorkspaceSnapshot, about: string): Map<string, Page> {
  const { collections, documents } = snapshot;
  const { topics, subpages, concepts, questions, relationships, relationshipTypes } = collections;
  const { attempts, questionReviews } = collections;
  const blocksOf = (id: Id | null) =>
    documents.find((document) => document.id === id)?.blocks ?? [];
  const topicNames = (ids: readonly Id[]): Item[] =>
    ids
      .flatMap((id) => topics.filter((topic) => topic.id === id))
      .map(({ name }) => ({ text: name }));
  /** With what it is in, as in "Knowledge / Java / Concurrency". */
  const nameOfSubpage = (id: Id): Item[] => {
    const subpage = subpages.find((other) => other.id === id);
    const parent = subpages.find((other) => other.id === subpage?.parentId);
    return subpage
      ? [
          {
            text: [MAIN_PAGES[subpage.scope], parent?.name, subpage.name]
              .filter(Boolean)
              .join(' / '),
          },
        ]
      : [];
  };
  const conceptItems = (ids: readonly Id[]) =>
    ids.flatMap((id) => concepts.filter((concept) => concept.id === id)).map(itemForConcept);

  const pages = new Map<string, Page>();
  const nameOfConcept = createNames();
  for (const concept of concepts) {
    const { id, title, description, references, documentId } = concept;
    pages.set(addressOfConcept(id), {
      path: `concepts/${nameOfConcept(title)}`,
      title,
      facts: [
        { name: 'Topics', items: topicNames(concept.topicIds) },
        { name: 'Pages', items: concept.subpageIds.flatMap(nameOfSubpage) },
        ...commonFacts(concept),
      ],
      text: description,
      blocks: blocksOf(documentId),
      lists: [
        {
          title: 'References',
          text: '',
          items: references.map(itemForReference),
        },
        {
          title: 'Connections',
          text: '',
          items: connectionsOf(id, relationships, relationshipTypes, conceptItems),
        },
        {
          title: 'Questions',
          text: '',
          items: questions.filter(({ conceptIds }) => conceptIds.includes(id)).map(itemForQuestion),
        },
      ],
    });
  }

  const nameOfQuestion = createNames();
  for (const question of questions) {
    const { id, title, note, answerDocumentId, confidence, reviewCount, lastReviewedAt } = question;
    const reviewed = lastReviewedAt
      ? `${plural(reviewCount, 'time')}, last on ${dayOf(lastReviewedAt)}`
      : 'Never';
    pages.set(addressOfQuestion(id), {
      path: `questions/${nameOfQuestion(title)}`,
      title,
      facts: [
        { name: 'Topics', items: topicNames(question.topicIds) },
        { name: 'Pages', items: question.subpageIds.flatMap(nameOfSubpage) },
        { name: 'Concepts', items: conceptItems(question.conceptIds) },
        ...commonFacts(question),
        { name: 'Confidence', items: [{ text: confidenceLabel(confidence) }] },
        { name: 'Reviewed', items: [{ text: reviewed }] },
      ],
      text: note,
      blocks: blocksOf(answerDocumentId),
      lists: [
        { title: 'References', text: '', items: question.references.map(itemForReference) },
        {
          title: 'Attempts',
          text: '',
          items: attempts.filter(({ questionId }) => questionId === id).map(itemForAttempt),
        },
      ],
    });
  }

  const nameOfAttempt = createNames();
  for (const attempt of attempts) {
    const { questionId, reviewId, documentId, seconds, createdAt } = attempt;
    const question = questions.find((candidate) => candidate.id === questionId);
    const review = questionReviews.find((candidate) => candidate.id === reviewId);
    const title = `${question?.title.trim() || 'Untitled'}, attempt of ${dayOf(createdAt)}`;
    pages.set(addressOfAttempt(attempt), {
      path: `attempts/${nameOfAttempt(title)}`,
      title,
      facts: [
        { name: 'Question', items: question ? [itemForQuestion(question)] : [] },
        { name: 'Began', items: [{ text: dayOf(createdAt) }] },
        { name: 'Took', items: [{ text: plural(Math.round(seconds / 60), 'minute') }] },
        {
          name: 'Confidence',
          items: [{ text: review ? confidenceLabel(review.confidence) : 'Not finished' }],
        },
      ],
      text: '',
      blocks: blocksOf(documentId),
      lists: [],
    });
  }

  const templates = collections.templates.toSorted((a, b) => a.order - b.order);
  const nameOfTemplate = createNames();
  for (const { id, name, documentId } of templates) {
    pages.set(addressOfTemplate(id), {
      path: `templates/${nameOfTemplate(name)}`,
      title: name.trim() || 'Untitled',
      facts: [],
      text: '',
      blocks: blocksOf(documentId),
      lists: [],
    });
  }

  /** A graph has no page: its concepts say how they are connected. */
  const drawnBoards = collections.boards.filter(drawingOf);
  const nameOfBoard = createNames();
  for (const board of drawnBoards) {
    const drawingId = drawingOf(board)!;
    const content = snapshot.drawings.find(({ id }) => id === drawingId)?.content;
    const linked = new Set(linksInDrawing(JSON.stringify(content ?? {})).map(({ id }) => id));
    pages.set(addressOfBoard(board.id), {
      path: `boards/${nameOfBoard(board.name)}`,
      title: titleOfBoard(board),
      facts: [
        { name: 'Topics', items: topicNames(board.topicIds) },
        { name: 'Pages', items: board.subpageIds.flatMap(nameOfSubpage) },
        { name: 'Created', items: [{ text: dayOf(board.createdAt) }] },
        { name: 'Changed', items: [{ text: dayOf(board.updatedAt) }] },
      ],
      text: board.description,
      blocks: [{ id: board.id, type: 'drawing', props: { drawingId }, children: [] }],
      lists: [
        {
          title: 'What it leads to',
          text: '',
          items: [
            ...concepts.filter(({ id }) => linked.has(id)).map(itemForConcept),
            ...questions.filter(({ id }) => linked.has(id)).map(itemForQuestion),
          ],
        },
      ],
    });
  }

  const owned = new Set([
    ...concepts.map(({ documentId }) => documentId),
    ...questions.map(({ answerDocumentId }) => answerDocumentId),
    ...attempts.map(({ documentId }) => documentId),
    ...templates.map(({ documentId }) => documentId),
  ]);
  const ownerless = documents.filter(({ id }) => !owned.has(id));
  const nameOfDocument = createNames();
  for (const { id, blocks, plainText } of ownerless) {
    const title = plainText.trim().split('\n')[0]!.slice(0, 60) || 'Empty document';
    pages.set(addressOfDocument(id), {
      path: `documents/${nameOfDocument(title)}`,
      title,
      facts: [{ name: 'Belongs to', items: [{ text: 'nothing any more' }] }],
      text: '',
      blocks,
      lists: [],
    });
  }

  const inNoTopic = ({ topicIds }: Concept | Question) =>
    !topicIds.some((id) => topics.some((topic) => topic.id === id));
  pages.set('/', {
    path: INDEX_PATH,
    title: 'HaoStudy',
    facts: [],
    text: about,
    blocks: [],
    lists: [
      ...topics
        .toSorted((a, b) => a.order - b.order)
        .flatMap(({ id, name, description, fundamentalConceptIds }) => [
          { title: name, text: description, items: [] },
          { title: `${name}: basics`, text: '', items: conceptItems(fundamentalConceptIds) },
          ...listsOf(`${name}: `, ({ topicIds }) => topicIds.includes(id)),
        ]),
      ...listsOf('Without a topic: ', inNoTopic),
      ...subpages
        .toSorted((a, b) => a.order - b.order)
        .map(({ id }) => ({
          title: `Page ${nameOfSubpage(id)[0]!.text}`,
          text: '',
          items: [
            ...concepts.filter(isOn(id)).map(itemForConcept),
            ...questions.filter(isOn(id)).map(itemForQuestion),
            ...collections.boards.filter(isOn(id)).map(itemForBoard),
          ],
        })),
      { title: 'Boards that are drawings', text: '', items: drawnBoards.map(itemForBoard) },
      {
        title: 'Templates',
        text: '',
        items: templates.map(({ id }) => {
          const url = addressOfTemplate(id);
          return { text: pages.get(url)!.title, url };
        }),
      },
      {
        title: 'Documents that belong to nothing any more',
        text: '',
        items: ownerless.map(({ id }) => {
          const url = addressOfDocument(id);
          return { text: pages.get(url)!.title, url };
        }),
      },
    ],
  });
  return pages;

  function listsOf(prefix: string, isWanted: (item: Concept | Question) => boolean) {
    const byTitle = (a: Item, b: Item) => a.text.localeCompare(b.text, 'en');
    return [
      { name: 'concepts', items: concepts.filter(isWanted).map(itemForConcept) },
      { name: 'questions', items: questions.filter(isWanted).map(itemForQuestion) },
    ].map(({ name, items }) => ({
      title: prefix + name,
      text: '',
      items: items.toSorted(byTitle),
    }));
  }
}

const addressOfConcept = (id: Id) => `/concepts/${id}`;
const addressOfQuestion = (id: Id) => `/questions/${id}`;
const addressOfAttempt = ({ id, questionId }: Attempt) => `/questions/${questionId}/attempts/${id}`;
const addressOfBoard = (id: Id) => `/boards/${id}`;
/** The app has no page for these. */
const addressOfTemplate = (id: Id) => `/templates/${id}`;
const addressOfDocument = (id: Id) => `/documents/${id}`;

const titleOf = ({ title, archivedAt }: Concept | Question): string =>
  `${title.trim() || 'Untitled'}${archivedAt ? ' (archived)' : ''}`;
const itemForConcept = (concept: Concept): Item => ({
  text: titleOf(concept),
  url: addressOfConcept(concept.id),
});
const itemForAttempt = (attempt: Attempt): Item => ({
  text: dayOf(attempt.createdAt),
  url: addressOfAttempt(attempt),
});
const itemForReference = ({ title, url }: ExternalReference): Item => ({ text: title || url, url });
const itemForQuestion = (question: Question): Item => ({
  text: titleOf(question),
  url: addressOfQuestion(question.id),
});

const titleOfBoard = ({ name }: Board): string => name.trim() || 'Untitled';
/** A graph is only named. */
const itemForBoard = (board: Board): Item => ({
  text: titleOfBoard(board),
  ...(drawingOf(board) && { url: addressOfBoard(board.id) }),
});

const dayOf = (at: string): string => at.slice(0, 'YYYY-MM-DD'.length);
const capitalized = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

const commonFacts = (item: Concept | Question): Page['facts'] =>
  [
    ['Status', capitalized(item.status)] as const,
    ['Priority', capitalized(item.priority)] as const,
    ['Created', dayOf(item.createdAt)] as const,
    ['Changed', dayOf(item.updatedAt)] as const,
    ...(item.archivedAt ? [['Archived', dayOf(item.archivedAt)] as const] : []),
  ].map(([name, text]) => ({ name, items: [{ text }] }));

function connectionsOf(
  id: Id,
  relationships: readonly Relationship[],
  types: readonly RelationshipType[],
  itemsFor: (ids: readonly Id[]) => Item[],
): Item[] {
  return relationships.flatMap((relationship) => {
    const { sourceId, targetId, typeId } = relationship;
    if (sourceId !== id && targetId !== id) return [];
    const isOutgoing = sourceId === id;
    const type = types.find((candidate) => candidate.id === typeId);
    const phrase = connectionPhrase(relationship, type, isOutgoing);
    return itemsFor([isOutgoing ? targetId : sourceId]).map(({ text, url }) => ({
      text: [phrase, text].filter(Boolean).join(': '),
      ...(url && { url }),
    }));
  });
}
