import { CONFIDENCE_LEVELS, isWeak } from '@/domain';
import { CURRENT_WORKSPACE } from '../shared/selection';
import type { Overview } from './schema';

const MEANING = {
  concept:
    'One piece of knowledge with a text. It exists once: topics, boards, questions and connections refer to it',
  topic:
    'An area of knowledge. Concepts, questions and boards can belong to several. Its fundamentals are what to learn first, in this order',
  connection:
    'Says how two concepts relate, such as "Redis uses hash slots". It reads from both sides, "Hash slots are used by Redis". What it says is its kind, or its label when the kind is not precise enough',
  board:
    'Concepts arranged by hand on a surface. A node is the place of one concept on it. A board shows the connections between its concepts by itself',
  question:
    'An interview question with an answer, about any number of concepts. Its note is what the user wants to remember for the next attempt, often a weak point',
  review: 'One attempt of the user to answer a question, with the confidence of that attempt',
  confidence:
    'How well the user could answer without looking: 1 blank, 2 weak, 3 partial, 4 good, 5 fluent; null: not rated yet. Below 4, or null, the question needs practice',
  document:
    'The text of a concept, or the answer of a question. It consists of blocks, such as paragraphs, lists, tables, code and drawings',
  status:
    'How far a concept or question is. Only the user decides: new is only noted down, editing is still being written, learning is ready and being learned, solid is known well',
  priority: 'How important it is for the user: high, medium or low',
  archived: 'Put away: hidden in the lists of the app, but complete and still connected',
  dates: 'All in UTC. The user can correct createdAt and updatedAt by hand',
};

const COUNTS = `
  SELECT
    (SELECT count(*) FROM concepts WHERE workspace_id = w.id) AS concepts,
    (SELECT count(archived_at) FROM concepts WHERE workspace_id = w.id) AS archivedConcepts,
    (SELECT count(*) FROM questions WHERE workspace_id = w.id) AS questions,
    (SELECT count(archived_at) FROM questions WHERE workspace_id = w.id) AS archivedQuestions,
    (SELECT count(*) FROM relationships WHERE workspace_id = w.id) AS connections,
    (SELECT count(*) FROM boards WHERE workspace_id = w.id) AS boards,
    (SELECT count(*) FROM drawings WHERE workspace_id = w.id) AS drawings,
    (SELECT count(*) FROM attachments WHERE workspace_id = w.id) AS files
  FROM (SELECT ${CURRENT_WORKSPACE} AS id) w`;

const TOPICS = `
  WITH in_topics AS (
    SELECT ct.topic_id, count(*) AS concepts
    FROM concepts c JOIN concept_topics ct ON ct.workspace_id = c.workspace_id AND ct.concept_id = c.id
    WHERE c.workspace_id = ${CURRENT_WORKSPACE} AND c.archived_at IS NULL
    GROUP BY ct.topic_id
  ),
  practice AS (
    SELECT qt.topic_id, count(*) AS questions,
      sum(q.confidence IS NULL OR q.confidence IN (SELECT value FROM json_each(?))) AS needsPractice,
      sum(q.confidence IS NULL) AS notRated,
      max(q.last_reviewed_at) AS lastReviewedAt
    FROM questions q JOIN question_topics qt ON qt.workspace_id = q.workspace_id AND qt.question_id = q.id
    WHERE q.workspace_id = ${CURRENT_WORKSPACE} AND q.archived_at IS NULL
    GROUP BY qt.topic_id
  )
  SELECT t.id, t.name, t.description,
    ifnull(i.concepts, 0) AS concepts,
    ifnull(p.questions, 0) AS questions,
    ifnull(p.needsPractice, 0) AS needsPractice,
    ifnull(p.notRated, 0) AS notRated,
    p.lastReviewedAt
  FROM topics t LEFT JOIN in_topics i ON i.topic_id = t.id LEFT JOIN practice p ON p.topic_id = t.id
  WHERE t.workspace_id = ${CURRENT_WORKSPACE}
  ORDER BY t.sort_order, t.id`;

const KINDS = `
  SELECT id, name, inverse_name AS inverseName, directed FROM relationship_types
  WHERE workspace_id = ${CURRENT_WORKSPACE} ORDER BY sort_order, id`;

type KindRow = Omit<Overview['connectionKinds'][number], 'directed'> & { directed: 0 | 1 };

const rowsOf = <T>(result: D1Result | undefined) => (result?.results ?? []) as T[];

export async function getOverview(db: D1Database): Promise<Overview> {
  const weak = CONFIDENCE_LEVELS.filter((confidence) => isWeak({ confidence }));
  const [counts, topics, kinds] = await db.batch([
    db.prepare(COUNTS),
    db.prepare(TOPICS).bind(JSON.stringify(weak)),
    db.prepare(KINDS),
  ]);
  const [count] = rowsOf<Overview['counts']>(counts);
  if (!count) throw new Error('The database did not count anything');
  return {
    meaning: MEANING,
    counts: count,
    topics: rowsOf<Overview['topics'][number]>(topics),
    connectionKinds: rowsOf<KindRow>(kinds).map((kind) => ({
      ...kind,
      directed: kind.directed === 1,
    })),
  };
}
