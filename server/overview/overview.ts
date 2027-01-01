import { CONFIDENCE_LEVELS, isWeak } from '@/domain';
import { CURRENT_WORKSPACE, VERSION } from '../shared/selection';
import type { Overview } from './schema';

const MEANING = {
  workspace:
    'The user has three, which are never mixed: the main one; Draft, for ideas in life, of which some are thrown away and what matters stays, without questions; and the Wiki, for texts about system design, without questions, boards and connections. What the app calls a wiki there is a concept here, and a tag is a topic. Tech and Life, which are to take the place of these three, are separate from them and from each other as well',
  concept:
    'One piece of knowledge with a text. It exists once: topics, boards, questions and connections refer to it',
  topic:
    'An area of knowledge. Concepts, questions and boards can belong to several. Its fundamentals are what to learn first, in this order',
  subpage:
    'A page that the user has made in Knowledge, Questions or Boards for what belongs together, and put it there by hand. The app calls it a page',
  connection:
    'Says how two concepts relate, such as "Redis uses hash slots". It reads from both sides, "Hash slots are used by Redis". What it says is its kind, or its label when the kind is not precise enough',
  board:
    'Concepts arranged by hand on a surface. A node is the place of one concept on it. A board shows the connections between its concepts by itself. A frame is a titled, colored area on one board around some of its concepts, and says nothing about them anywhere else. A board of the type `drawing` has neither: it is a free drawing, whose shapes can link to a concept or question',
  question:
    'An interview question with an answer, about any number of concepts. Its note is what the user wants to remember for the next attempt, often a weak point',
  review: 'One time that the user has practiced a question, with the confidence of that time',
  attempt:
    'What the user wrote from memory to answer a question, against the clock as in an interview. It shows what they knew that day, so it is no knowledge: the search does not find it, and it can only be read',
  confidence:
    'How well the user could answer without looking: 1 blank, 2 weak, 3 partial, 4 good, 5 fluent; null: not rated yet. Below 4, or null, the question needs practice',
  document:
    'The text of a concept or template, the answer of a question, or an attempt. It consists of blocks, such as paragraphs, lists, tables, code and drawings',
  template:
    'The headings that the user starts a kind of text with, such as the answer to a design problem. It is no knowledge. When you write a new text, begin with the one that fits',
  status:
    'How far a concept or question is. Only the user decides: new is only noted down, editing is still being written, learning is ready and being learned, solid is known well',
  priority: 'How important it is for the user: high, medium or low',
  archived:
    'Put away: hidden in the lists of the app, but complete and still connected. Whatever refers to it says so with archivedAt. The graph and the numbers of the topics leave it out',
  dates: 'All in UTC. The user can correct createdAt and updatedAt by hand',
};

const count = (table: string, columns: string) =>
  `(SELECT ${columns} FROM ${table} WHERE workspace_id = ${CURRENT_WORKSPACE})`;

const COUNTS = `
  SELECT * FROM
    ${count('concepts', 'count(*) AS concepts, count(archived_at) AS archivedConcepts')},
    ${count('questions', 'count(*) AS questions, count(archived_at) AS archivedQuestions')},
    ${count('relationships', 'count(*) AS connections')},
    ${count('boards', 'count(*) AS boards')},
    ${count('drawings', 'count(*) AS drawings')},
    ${count('attachments', 'count(*) AS files')}`;

/**
 * What belongs to each topic. `CROSS JOIN` and the names of the indexes make the database go from topic to topic. It would
 * begin with all questions otherwise, and sort them by topic, which reads them once more.
 */
const TOPICS = `
  WITH in_topics AS (
    SELECT t.id, count(*) AS concepts FROM topics t
    CROSS JOIN concept_topics ct INDEXED BY concept_topics_by_topic
      ON ct.topic_id = t.id AND ct.workspace_id = t.workspace_id
    CROSS JOIN concepts c ON c.workspace_id = ct.workspace_id AND c.id = ct.concept_id
    WHERE t.workspace_id = ${CURRENT_WORKSPACE} AND c.archived_at IS NULL
    GROUP BY t.id
  ),
  practice AS (
    SELECT t.id, count(*) AS questions,
      sum(q.confidence IS NULL OR q.confidence < ?) AS needsPractice,
      sum(q.confidence IS NULL) AS notRated,
      max(q.last_reviewed_at) AS lastReviewedAt
    FROM topics t
    CROSS JOIN question_topics qt INDEXED BY question_topics_by_topic
      ON qt.topic_id = t.id AND qt.workspace_id = t.workspace_id
    CROSS JOIN questions q ON q.workspace_id = qt.workspace_id AND q.id = qt.question_id
    WHERE t.workspace_id = ${CURRENT_WORKSPACE} AND q.archived_at IS NULL
    GROUP BY t.id
  )
  SELECT t.id, ${VERSION} AS version, t.name, t.description,
    ifnull(i.concepts, 0) AS concepts,
    ifnull(p.questions, 0) AS questions,
    ifnull(p.needsPractice, 0) AS needsPractice,
    ifnull(p.notRated, 0) AS notRated,
    p.lastReviewedAt
  FROM topics t LEFT JOIN in_topics i ON i.id = t.id LEFT JOIN practice p ON p.id = t.id
  WHERE t.workspace_id = ${CURRENT_WORKSPACE}
  ORDER BY t.sort_order, t.id`;

const KINDS = `
  SELECT id, name, inverse_name AS inverseName, directed FROM relationship_types
  WHERE workspace_id = ${CURRENT_WORKSPACE} ORDER BY sort_order, id`;

type KindRow = Omit<Overview['connectionKinds'][number], 'directed'> & { directed: 0 | 1 };

const rowsOf = <T>(result: D1Result | undefined) => (result?.results ?? []) as T[];

export async function getOverview(db: D1Database): Promise<Overview> {
  const good = CONFIDENCE_LEVELS.find((confidence) => !isWeak({ confidence }));
  const [counts, topics, kinds] = await db.batch([
    db.prepare(COUNTS),
    db.prepare(TOPICS).bind(good),
    db.prepare(KINDS),
  ]);
  const [counted] = rowsOf<Overview['counts']>(counts);
  if (!counted) throw new Error('The database did not count anything');
  return {
    meaning: MEANING,
    counts: counted,
    topics: rowsOf<Overview['topics'][number]>(topics),
    connectionKinds: rowsOf<KindRow>(kinds).map((kind) => ({
      ...kind,
      directed: kind.directed === 1,
    })),
  };
}
