import {
  attachmentUrl,
  documentToPlainText,
  EMPTY_CONCEPT_FILTER,
  EMPTY_QUESTION_FILTER,
  firstViewId,
  markdownToBlocks,
  STARTING_TEMPLATE_TEXTS,
  STARTING_TEMPLATES,
  type Attachment,
  type Collections,
  type Concept,
  type Confidence,
  type Id,
  type Question,
  type QuestionReview,
  type RichDocument,
  type SavedView,
  type Status,
  type TableLayout,
} from '@/domain';
import { layoutBoard } from './board-layout';
import { parseRelations } from './content-types';
import {
  boardContents,
  catalog,
  imageContents,
  relationContents,
  topicContents,
} from './load-content';
import { createRandom, type Random } from './random';

export interface MockWorkspace {
  collections: { [K in keyof Collections]: Collections[K][] };
  documents: RichDocument[];
  drawings: never[];
  attachments: Attachment[];
}

const DAY = 86_400_000;

const topicId = (key: string): Id => `top_${key}`;
const conceptId = (key: string): Id => `cpt_${key}`;

/**
 * Builds the demo workspace from the files in content/. Ids derive from content keys, so links
 * and tests stay valid; only dates depend on `now`.
 */
export function generateMockWorkspace(now: number = Date.now(), seed = 20): MockWorkspace {
  const random = createRandom(seed);
  const daysAgo = (days: number) => new Date(now - days * DAY).toISOString();
  /** A record created some months ago and last touched at a later moment. */
  const history = (maxAge = 280) => {
    const created = random.int(12, maxAge) + random.next();
    const updated = created * random.next() ** 1.6;
    return { createdAt: daysAgo(created), updatedAt: daysAgo(updated) };
  };

  const documents: RichDocument[] = [];
  const addDocument = (
    id: Id,
    markdown: string,
    dates: { createdAt: string; updatedAt: string },
  ) => {
    const source = markdown.replace(
      /\(asset:([\w-]+)\)/g,
      (_, name: string) => `(${attachmentUrl(`att_${name}`)})`,
    );
    const blocks = markdownToBlocks(source, `${id}-`);
    documents.push({
      id,
      format: 'blocks',
      formatVersion: 1,
      blocks,
      plainText: documentToPlainText(blocks),
      ...dates,
    });
    return id;
  };

  const boardConcepts = new Set(
    boardContents.flatMap((board) => board.groups.flatMap((group) => group.concepts)),
  );
  const titles = new Map<string, string>();
  const concepts: Concept[] = Object.entries(catalog.concepts).flatMap(([topic, entries]) =>
    Object.entries(entries).map(([key, entry]) => {
      const [title = key, ...extraTopics] = Array.isArray(entry) ? entry : [entry];
      titles.set(key, title);
      const content = topicContents[topic]?.concepts[key];
      const dates = history();
      const isArchived =
        content?.priority === 'low' && !boardConcepts.has(key) && random.chance(0.12);
      return {
        id: conceptId(key),
        title,
        description: plain(content?.description ?? ''),
        topicIds: [topic, ...extraTopics].map(topicId),
        subpageIds: [],
        status: content?.status ?? 'new',
        priority: content?.priority ?? 'medium',
        documentId: content?.doc ? addDocument(`doc_${key}`, content.doc, dates) : null,
        archivedAt: isArchived ? dates.updatedAt : null,
        typeId: null,
        missed: '',
        lastResult: null,
        practicedAt: null,
        practiceCount: 0,
        values: {},
        ...dates,
        datesSetAt: null,
      };
    }),
  );
  const statusOf = new Map(concepts.map((concept) => [concept.id, concept.status]));

  const questions: Question[] = [];
  const questionReviews: QuestionReview[] = [];
  for (const [topic, content] of Object.entries(topicContents)) {
    content.questions.forEach((source, index) => {
      const key = `${topic}-${String(index + 1).padStart(2, '0')}`;
      const id = `qst_${key}`;
      const dates = history();
      const conceptIds = source.concepts.map(conceptId);
      const reviews = createReviews(
        id,
        conceptIds.map((c) => statusOf.get(c)),
        random,
        daysAgo,
      );
      questionReviews.push(...reviews);
      const confidence = reviews.at(-1)?.confidence ?? null;
      questions.push({
        id,
        title: plain(source.q),
        note: '',
        answerDocumentId: source.answer
          ? addDocument(`doc_answer-${key}`, source.answer, dates)
          : null,
        subpageIds: [],
        topicIds: [...new Set([topic, ...(source.topics ?? [])])].map(topicId),
        conceptIds: [...new Set(conceptIds)],
        status: statusFrom(confidence),
        priority: source.priority ?? 'medium',
        difficulty: source.difficulty,
        confidence,
        lastReviewedAt: reviews.at(-1)?.reviewedAt ?? null,
        reviewCount: reviews.length,
        archivedAt: random.chance(0.015) ? dates.updatedAt : null,
        ...dates,
        datesSetAt: null,
      });
    });
  }

  const boards = boardContents.map((board) => ({
    id: `brd_${board.key}`,
    name: board.name,
    description: board.description,
    topicIds: board.topics.map(topicId),
    subpageIds: [],
    priority: board.priority ?? 'low',
    hiddenRelationshipIds: [],
    drawingIds: [],
    isMindmap: false,
    ...history(200),
    datesSetAt: null,
  }));

  return {
    collections: {
      topics: Object.entries(catalog.topics).map(([key, topic], order) => ({
        id: topicId(key),
        ...topic,
        parentId: null,
        fundamentalConceptIds: (topicContents[key]?.fundamentals ?? []).map(conceptId),
        order,
        ...history(),
      })),
      subpages: [],
      concepts,
      relationshipTypes: Object.entries(catalog.relationshipTypes).map(
        ([key, { inverse, ...type }], order) => ({
          id: `rlt_${key}`,
          ...type,
          inverseName: inverse,
          order,
          ...history(),
        }),
      ),
      relationships: Object.values(relationContents)
        .flatMap((source) => parseRelations(source).relations)
        .map(({ source, type, target, label }) => ({
          id: `rel_${source}--${target}`,
          sourceId: conceptId(source),
          targetId: conceptId(target),
          typeId: `rlt_${type}`,
          directed: catalog.relationshipTypes[type]?.directed ?? false,
          label,
          note: '',
          ...history(),
        })),
      boards,
      boardFrames: [],
      boardNodes: boardContents.flatMap((board, index) =>
        layoutBoard(board, (key) => titles.get(key) ?? key, random).map(
          ({ concept, group, isHub, ...box }) => ({
            id: `nod_${board.key}--${concept}`,
            boardId: `brd_${board.key}`,
            conceptId: conceptId(concept),
            ...box,
            shape: board.groups[group]?.shape ?? (isHub ? ('pill' as const) : ('rounded' as const)),
            color: board.groups[group]?.color ?? null,
            frameId: null,
            createdAt: boards[index]!.createdAt,
            updatedAt: boards[index]!.updatedAt,
          }),
        ),
      ),
      questions,
      questionReviews,
      attempts: [],
      savedViews: createSavedViews(daysAgo(30)),
      templates: [...STARTING_TEMPLATES],
      fields: [],
      choices: [],
      folders: [],
      tableViews: [],
      practiceResults: [],
    },
    documents: [...documents, ...STARTING_TEMPLATE_TEXTS],
    drawings: [],
    attachments: Object.entries(imageContents).map(([name, svg]) => {
      const blob = new Blob([svg], { type: 'image/svg+xml' });
      return {
        id: `att_${name}`,
        name: `${name}.svg`,
        mimeType: blob.type,
        size: blob.size,
        blob,
        createdAt: daysAgo(60),
      };
    }),
  };
}

const statusFrom = (confidence: Confidence | null): Status =>
  confidence === null ? 'new' : confidence < 4 ? 'learning' : 'solid';

/** Recall follows how well the related concepts are known, and improves with repetition. */
function createReviews(
  questionId: Id,
  statuses: (Concept['status'] | undefined)[],
  random: Random,
  daysAgo: (days: number) => string,
): QuestionReview[] {
  const level = { new: 0, editing: 2, learning: 2.6, solid: 4 };
  const average =
    statuses.reduce((sum, status) => sum + level[status ?? 'new'], 0) /
    Math.max(1, statuses.length);
  if (average < 1 ? random.chance(0.85) : random.chance(0.18)) return [];
  const count = random.int(1, average > 3 ? 7 : 4);
  let age = random.int(3, 40) + count * random.int(6, 20);
  let previousConfidence: Confidence | null = null;
  return Array.from({ length: count }, (_, index) => {
    const progress = (index + 1) / count;
    const value = Math.round(1 + (average - 0.6) * progress + (random.next() - 0.4) * 1.4);
    const confidence = Math.max(1, Math.min(5, value)) as Confidence;
    const review = {
      id: `rev_${questionId.slice(4)}-${index}`,
      questionId,
      reviewedAt: daysAgo(age + random.next()),
      confidence,
      previousConfidence,
    };
    previousConfidence = confidence;
    age = Math.max(0.2, age - random.int(4, 20));
    return review;
  });
}

function createSavedViews(createdAt: string): SavedView[] {
  const layout: TableLayout = {
    display: 'table',
    sorting: [],
    hiddenColumns: [],
    columnOrder: [],
    columnWidths: {},
    groupBy: null,
  };
  const dates = { createdAt, updatedAt: createdAt };
  return [
    {
      id: firstViewId('concepts', null),
      scope: 'concepts',
      name: 'All',
      filter: EMPTY_CONCEPT_FILTER,
      layout: {
        ...layout,
        sorting: [{ id: 'title', desc: false }],
        hiddenColumns: ['description', 'created'],
      },
      subpageIds: [],
      order: -1,
      ...dates,
    },
    {
      id: firstViewId('questions', null),
      scope: 'questions',
      name: 'All',
      filter: EMPTY_QUESTION_FILTER,
      layout: {
        ...layout,
        sorting: [{ id: 'created', desc: true }],
        hiddenColumns: ['concepts', 'reviews', 'updated'],
      },
      subpageIds: [],
      order: -1,
      ...dates,
    },
    {
      id: 'viw_concept-gaps',
      scope: 'concepts',
      name: 'Priority gaps',
      filter: {
        ...EMPTY_CONCEPT_FILTER,
        priorities: ['high'],
        statuses: ['new', 'editing'],
      },
      layout: { ...layout, sorting: [{ id: 'status', desc: false }] },
      subpageIds: [],
      order: 0,
      ...dates,
    },
    {
      id: 'viw_concepts-by-topic',
      scope: 'concepts',
      name: 'By topic',
      filter: EMPTY_CONCEPT_FILTER,
      layout: { ...layout, groupBy: 'topic' },
      subpageIds: [],
      order: 1,
      ...dates,
    },
    {
      id: 'viw_weak-questions',
      scope: 'questions',
      name: 'Weak spots',
      filter: { ...EMPTY_QUESTION_FILTER, priorities: ['high', 'medium'], confidences: [1, 2] },
      layout: {
        ...layout,
        sorting: [
          { id: 'confidence', desc: false },
          { id: 'priority', desc: false },
        ],
      },
      subpageIds: [],
      order: 0,
      ...dates,
    },
    {
      id: 'viw_redis-interview',
      scope: 'questions',
      name: 'Redis interview',
      filter: { ...EMPTY_QUESTION_FILTER, topicIds: [topicId('redis')] },
      layout: { ...layout, groupBy: 'confidence' },
      subpageIds: [],
      order: 1,
      ...dates,
    },
  ];
}

/** Titles and descriptions are plain text; only documents can show inline code. */
function plain(text: string): string {
  return text.replaceAll('`', '');
}
