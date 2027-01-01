import { forgottenSince, TYPE_FIELD_ID, type Id, type ResultFilterValue } from '@/domain';
import { listFields } from '../fields/fields';
import { listFolders } from '../folders/folders';
import { listLineKinds } from '../lines/kinds';
import { CURRENT_WORKSPACE } from '../shared/selection';
import { RESULT } from '../shared/table-filter';
import { listTopics } from '../topics/topics';
import { spaceIn } from '../workspaces/spaces';
import type { Overview } from './schema';

const MEANING = {
  workspace:
    'There are two, which are never mixed: Tech, and Life for everything else, such as finances. Each has its own concepts, topics, fields, folders and lines. Only the kinds of line are one list for both. Nothing is practiced in Life',
  concept:
    'One thing to learn, practice or keep. Everything is a concept: an idea, a question, a wiki, a template. It has a name, one page, a type, topics and fields. It exists once, and lines, links and drawings lead to it',
  type: 'What a concept is. idea: one thing to understand. question: its name is an interview question, and its page is the answer. wiki: a long text about something big. template: headings that new pages can start with, and no knowledge; lists leave it out unless they ask for it. The user can have more',
  page: 'The inside of a concept: a text of blocks, such as paragraphs, lists, tables, code, pictures and drawings. A block of the kind question shows another concept, a question about this one',
  topic:
    'What concepts are about. Topics are a tree, and only a name and a color. Whoever asks for a topic finds what is about the ones below it as well, so a concept only has the nearest ones',
  field:
    'Everything else about a concept, shown as a column. Ready-made: type, topics, status, priority, and in Tech result, practiced and missed. The user can make more, which hold choices, a text, a number or a day',
  status:
    'How good the page of a concept is, as the user sees it: new (almost empty), editing (not enough yet), learning (enough to practice), solid (perfect). It changes only when he says so',
  priority: 'How important it is to him: high, medium or low',
  folder:
    'An item on the left side of the app, which can be in another one. It contains table views, and no concepts',
  tableView:
    'A list of concepts with its own filter, columns and sorting: a tab in a folder. It contains none, so deleting it deletes none',
  line: 'How two concepts relate, such as "Redis uses hash slots". It reads from both sides: "Hash slots are used by Redis". What it says is its kind, or its label. It can have a note',
  drawing:
    'A knowledge graph, a mindmap or a free drawing (Excalidraw) on the page of a concept. Its nodes are text, or lead to a concept. A graph shows the lines between its concepts by itself. Programs and AIs see all of it, and cannot draw',
  note: 'A small text on words or a block of a page, or on something in a drawing, which he sees when he hovers over it. In Markdown: {==words==}{>>note<<}, and {>>note<<} at the end of a block',
  link: 'A text can link to a concept: [Redis](/concepts/<id>). That is no line',
  result:
    'How well he knew a concept when he practiced it, without looking: no, partly or good. "never" when that was never or more than 3 months ago. It comes again after a day, 3 days or a week',
  missed: 'His own quick note about a concept: what he did not remember',
  dates: 'All in UTC. He can correct createdAt and updatedAt by hand',
};

const count = (table: string, name: string) =>
  `(SELECT count(*) FROM ${table} WHERE workspace_id = ${CURRENT_WORKSPACE}) AS ${name}`;
const COUNTS = `SELECT ${count('concepts', 'concepts')}, ${count('topics', 'topics')},
  ${count('relationships', 'lines')}, ${count('drawings', 'drawings')}, ${count('attachments', 'files')}`;

const TYPES = `SELECT type_id AS id, count(*) AS number FROM concepts
  WHERE workspace_id = ${CURRENT_WORKSPACE} GROUP BY type_id`;

/** What belongs to each topic. `CROSS JOIN` and the name of the index make the database go from topic to topic, instead of reading all concepts for each. */
const TOPICS = `
  SELECT l.topic_id AS id, ${RESULT} AS result, count(*) AS number FROM topics o
  CROSS JOIN concept_topics l INDEXED BY concept_topics_by_topic ON l.topic_id = o.id AND l.workspace_id = o.workspace_id
  CROSS JOIN concepts t ON t.workspace_id = l.workspace_id AND t.id = l.concept_id
  WHERE o.workspace_id = ${CURRENT_WORKSPACE} GROUP BY l.topic_id, 2`;

interface TopicRow {
  id: Id;
  result: ResultFilterValue;
  number: number;
}

/** More than anybody has. Who has more finds the rest in the lists. */
const ALL = { limit: 1_000, offset: 0 };

export async function getOverview(db: D1Database): Promise<Overview> {
  const isPracticed = spaceIn(db) !== 'life';
  const [[counted, ofTypes, inTopics], topics, fields, folders, kinds] = await Promise.all([
    db.batch([
      db.prepare(COUNTS),
      db.prepare(TYPES),
      db.prepare(TOPICS).bind(forgottenSince(Date.now())),
    ]),
    listTopics(db, ALL),
    listFields(db, ALL),
    listFolders(db, ALL),
    listLineKinds(db, ALL),
  ]);
  const [counts] = counted!.results as Omit<Overview['counts'], 'conceptsOfType'>[];
  const types = fields.items.find(({ id }) => id === TYPE_FIELD_ID)?.choices ?? [];
  const nameOfType = new Map(types.map(({ id, name }) => [id, name]));
  const conceptsOfType: Record<string, number> = {};
  for (const { id, number } of ofTypes!.results as { id: Id | null; number: number }[]) {
    const name = nameOfType.get(id ?? '') ?? 'without a type';
    conceptsOfType[name] = (conceptsOfType[name] ?? 0) + number;
  }
  const rows = Map.groupBy(inTopics!.results as unknown as TopicRow[], ({ id }) => id);
  return {
    meaning: MEANING,
    counts: { ...counts!, conceptsOfType },
    topics: topics.items.map(({ id, version, name, parentId }) => {
      const results = rows.get(id) ?? [];
      return {
        id,
        version,
        name,
        parentId,
        concepts: results.reduce((sum, { number }) => sum + number, 0),
        ...(isPracticed &&
          results.length > 0 && {
            results: Object.fromEntries(results.map(({ result, number }) => [result, number])),
          }),
      };
    }),
    fields: fields.items.map(({ id, name, holds, isMultiple, choices }) => ({
      id,
      name,
      holds,
      isMultiple,
      choices: choices.map((choice) => ({ id: choice.id, name: choice.name })),
    })),
    folders: folders.items.map(({ id, name, parentId, tableViews }) => ({
      id,
      name,
      parentId,
      tableViews,
    })),
    lineKinds: kinds.items.map(({ id, name, inverseName, directed }) => ({
      id,
      name,
      inverseName,
      directed,
    })),
  };
}
