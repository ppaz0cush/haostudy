import {
  describeNeed,
  linksInDrawing,
  onlyHere,
  type Id,
  type LinkedItem,
  type Surroundings,
} from '@/domain';
import { parseLeading, prepareLeading } from '../mentions/leading';
import type { Edit } from '../shared/edit';
import { ORDERS } from '../shared/fields';
import { findCurrentWorkspace } from '../workspaces/workspaces';

/** A concept can be in hundreds of texts. As many as the app shows. */
const MOST_REASONS = 3;

export interface Named {
  id: Id;
  title: string;
  archivedAt?: string | null;
}

interface OnlyHere {
  /** From before anything was read. Whoever deletes passes it on to `edit`, which then notices whatever was saved since. */
  since: Edit<unknown>['since'];
  /** Those that exist. */
  boards: Named[];
  /** By title, as those that stay. */
  going: Named[];
  /** The other concepts of these boards, each with what needs it, in plain words. */
  staying: (Named & { because: string[] })[];
  /** Questions that a shape leads to. They stay in any case. */
  questions: Named[];
}

/*
 * A board can have hundreds of concepts, with thousands of connections. Whole records would be more than the server may calculate for one request, so this
 * reads nothing but ids and titles. ?1 is the workspace, ?2 the ids. D1 allows five SELECTs in one UNION.
 */
const ARE_THESE = 't.workspace_id = ?1 AND t.id IN (SELECT value FROM json_each(?2))';
const BOARDS = `SELECT t.id, t.name AS title FROM boards t WHERE ${ARE_THESE}`;
const CONCEPTS = `SELECT t.id, t.title, t.archived_at AS archivedAt FROM concepts t WHERE ${ARE_THESE} ORDER BY ${ORDERS.title}`;
const QUESTIONS = `SELECT t.id, t.title, t.archived_at AS archivedAt FROM questions t WHERE ${ARE_THESE}`;
/** Everything that can need a concept. An attempt is called what its question is called. */
const NEEDING = [
  BOARDS,
  CONCEPTS,
  QUESTIONS,
  `SELECT t.id, q.title, q.archived_at AS archivedAt FROM attempts t
   CROSS JOIN questions q ON q.workspace_id = ?1 AND q.id = t.question_id WHERE ${ARE_THESE}`,
  `SELECT t.id, t.name AS title FROM topics t WHERE ${ARE_THESE}`,
  `SELECT t.id, t.name AS title FROM templates t WHERE ${ARE_THESE}`,
];

const NODES = `
  SELECT concept_id AS conceptId FROM board_nodes
  WHERE workspace_id = ?1 AND board_id IN (SELECT value FROM json_each(?2))`;
const DRAWINGS = `
  SELECT d.content FROM json_each(?2) b
  CROSS JOIN board_drawings l ON l.workspace_id = ?1 AND l.board_id = b.value
  CROSS JOIN drawings d ON d.workspace_id = ?1 AND d.id = l.drawing_id`;

/** What uses these concepts, apart from texts. Connections between two of them are no reason to stay, and can be thousands. */
const USES = `
  WITH c AS (SELECT value AS id FROM json_each(?2))
  SELECT 'node' AS type, n.board_id AS source, c.id AS target
  FROM c CROSS JOIN board_nodes n INDEXED BY board_nodes_by_concept ON n.workspace_id = ?1 AND n.concept_id = c.id
  UNION ALL SELECT 'question', l.question_id, c.id
  FROM c CROSS JOIN question_concepts l INDEXED BY question_concepts_by_concept ON l.workspace_id = ?1 AND l.concept_id = c.id
  UNION ALL SELECT 'topic', l.topic_id, c.id
  FROM c CROSS JOIN topic_fundamentals l INDEXED BY topic_fundamentals_by_concept ON l.workspace_id = ?1 AND l.concept_id = c.id
  UNION ALL SELECT 'connection', r.target_id, c.id
  FROM c CROSS JOIN relationships r INDEXED BY relationships_by_source ON r.workspace_id = ?1 AND r.source_id = c.id
  WHERE r.target_id NOT IN (SELECT id FROM c)
  UNION ALL SELECT 'connection', r.source_id, c.id
  FROM c CROSS JOIN relationships r INDEXED BY relationships_by_target ON r.workspace_id = ?1 AND r.target_id = c.id
  WHERE r.source_id NOT IN (SELECT id FROM c)`;

function parseUses(rows: readonly { type: string; source: Id; target: Id }[]) {
  const uses = Map.groupBy(rows, ({ type }) => type);
  const usesBy = (type: string) => uses.get(type) ?? [];
  return {
    nodes: usesBy('node').map((it) => ({ boardId: it.source, conceptId: it.target })),
    questions: usesBy('question').map((it) => ({ id: it.source, conceptIds: [it.target] })),
    topics: usesBy('topic').map((it) => ({ id: it.source, fundamentalConceptIds: [it.target] })),
    relationships: usesBy('connection').map((it) => ({
      sourceId: it.source,
      targetId: it.target,
    })),
  } satisfies Partial<Surroundings>;
}

/**
 * Which concepts of these boards are nowhere else, and why the others stay. The app finds it out by the same rule (`src/data/only-here.ts`), also with
 * `among`: only these concepts are looked at then, and any other needs what it uses.
 */
export async function findOnlyHere(
  db: D1Database,
  boardIds: readonly Id[],
  among?: ReadonlySet<Id>,
): Promise<OnlyHere> {
  const workspace = await findCurrentWorkspace(db);
  if (!workspace) return { since: undefined, boards: [], going: [], staying: [], questions: [] };
  const about = (sql: string, ids: readonly Id[]) =>
    db.prepare(sql).bind(workspace.id, JSON.stringify(ids));
  const rowsOf = <T>(result: D1Result | undefined) => (result?.results ?? []) as T[];

  const [boards, nodes, drawings] = await db.batch([
    about(BOARDS, boardIds),
    about(NODES, boardIds),
    about(DRAWINGS, boardIds),
  ]);
  const shapes = rowsOf<{ content: string }>(drawings).flatMap(({ content }) =>
    linksInDrawing(content),
  );
  const linked = (wanted: LinkedItem['type']) =>
    shapes.flatMap(({ type, id }) => (type === wanted ? [id] : []));
  const ids = [
    ...rowsOf<{ conceptId: Id }>(nodes).map(({ conceptId }) => conceptId),
    ...linked('concept'),
  ].filter((id) => !among || among.has(id));

  const [concepts, uses, links, questions] = await db.batch([
    about(CONCEPTS, ids),
    about(USES, ids),
    prepareLeading(db, workspace.id, ids),
    about(QUESTIONS, linked('question')),
  ]);
  const onBoards = rowsOf<Named>(concepts);
  const { going, staying } = onlyHere(
    boardIds,
    onBoards.map(({ id }) => id),
    { ...parseUses(rowsOf(uses)), links: parseLeading(links) },
  );

  const shown = [...staying.values()].flatMap((needs) => needs.slice(0, MOST_REASONS));
  const needing = await db.batch(
    NEEDING.map((sql) =>
      about(
        sql,
        shown.map(({ id }) => id),
      ),
    ),
  );
  const named = new Map(needing.flatMap((it) => rowsOf<Named>(it)).map((it) => [it.id, it]));
  const goes = new Set(going);
  return {
    since: workspace,
    boards: rowsOf(boards),
    going: onBoards.filter(({ id }) => goes.has(id)),
    staying: onBoards.flatMap((concept) => {
      const needs = staying.get(concept.id);
      if (!needs) return [];
      const reasons = needs
        .slice(0, MOST_REASONS)
        .map((need) => describeNeed(need, (_, id) => named.get(id)));
      const more = needs.length - reasons.length;
      return { ...concept, because: [...reasons, ...(more > 0 ? [`and ${more} more`] : [])] };
    }),
    questions: rowsOf(questions),
  };
}
