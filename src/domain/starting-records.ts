import type { Choice, Field, Folder, RelationshipType, TableView } from './entities';
import {
  FALLBACK_RELATIONSHIP_TYPE_ID,
  IDEA_TYPE_ID,
  QUESTION_TYPE_ID,
  TEMPLATE_TYPE_ID,
  TYPE_FIELD_ID,
  WIKI_TYPE_ID,
} from './entities';
import { EMPTY_TABLE_FILTER } from './queries/table-filter';
import type { Space } from './spaces';

/** Fixed, because the database gets the same ones on its own (`server/migrations/0001_tech_and_life.sql`). */
const AT = '2027-01-01T00:00:00.000Z';
const stamps = { createdAt: AT, updatedAt: AT };

const TYPE_FIELD: Field = {
  id: TYPE_FIELD_ID,
  name: 'Type',
  holds: 'choices',
  isMultiple: false,
  order: 0,
  ...stamps,
};

const type = (id: string, name: string, color: Choice['color'], order: number): Choice => ({
  id,
  fieldId: TYPE_FIELD_ID,
  name,
  color,
  order,
  ...stamps,
});
const TYPES: readonly Choice[] = [
  type(IDEA_TYPE_ID, 'idea', 'blue', 0),
  type(WIKI_TYPE_ID, 'wiki', 'teal', 1),
  type(QUESTION_TYPE_ID, 'question', 'amber', 2),
  type(TEMPLATE_TYPE_ID, 'template', 'gray', 3),
];

const folder = (id: string, name: string, order: number): Folder => ({
  id,
  name,
  parentId: null,
  order,
  ...stamps,
});

/** What a new table view shows before the user chooses anything. */
export const FIRST_COLUMNS: readonly string[] = [
  'title',
  'type',
  'topics',
  'status',
  'priority',
  'updated',
];
/** Not by when something was changed: rows would jump away while they are edited. */
export const FIRST_LAYOUT: TableView['layout'] = {
  display: 'table',
  sorting: [{ id: 'title', desc: false }],
  columnWidths: {},
  groupBy: null,
};

const everything: TableView = {
  id: 'tbv_everything',
  folderId: 'fol_everything',
  name: 'Everything',
  filter: EMPTY_TABLE_FILTER,
  columns: FIRST_COLUMNS,
  layout: FIRST_LAYOUT,
  practiceOrder: 'random',
  order: 0,
  ...stamps,
};
const questions: TableView = {
  ...everything,
  id: 'tbv_questions',
  folderId: 'fol_questions',
  name: 'Questions',
  filter: { ...EMPTY_TABLE_FILTER, typeIds: [QUESTION_TYPE_ID] },
  columns: ['title', 'topics', 'priority', 'result', 'practiced', 'missed'],
};

/** A question asks about a concept. Only Tech has it, and only the user makes lines of it. */
export const ASKS_ABOUT_ID = 'rlt_asks-about';

const kind = (
  id: string,
  name: string,
  inverseName: string,
  color: RelationshipType['color'],
  line: RelationshipType['line'],
  order: number,
): RelationshipType => ({
  id,
  name,
  inverseName,
  directed: name !== inverseName,
  color,
  line,
  order,
  ...stamps,
});
const KINDS_OF_LINE: readonly RelationshipType[] = [
  kind(FALLBACK_RELATIONSHIP_TYPE_ID, 'related to', 'related to', 'gray', 'dotted', 0),
  kind('rlt_uses', 'uses', 'used by', 'blue', 'solid', 1),
  kind('rlt_part-of', 'part of', 'contains', 'teal', 'solid', 2),
  kind('rlt_is-a', 'is a kind of', 'has variant', 'indigo', 'solid', 3),
  kind('rlt_depends-on', 'depends on', 'required by', 'orange', 'solid', 4),
  kind('rlt_enables', 'enables', 'enabled by', 'green', 'solid', 5),
  kind('rlt_implements', 'implements', 'implemented by', 'purple', 'solid', 6),
  kind('rlt_solves', 'solves', 'solved by', 'green', 'dashed', 7),
  kind('rlt_causes', 'causes', 'caused by', 'red', 'dashed', 8),
  kind('rlt_alternative-to', 'alternative to', 'alternative to', 'amber', 'dashed', 9),
  kind('rlt_contrasts-with', 'contrasts with', 'contrasts with', 'pink', 'dotted', 10),
  kind(ASKS_ABOUT_ID, 'asks about', 'asked in', 'gray', 'solid', 11),
];

interface StartingRecords {
  relationshipTypes: readonly RelationshipType[];
  fields: readonly Field[];
  choices: readonly Choice[];
  folders: readonly Folder[];
  tableViews: readonly TableView[];
}

/**
 * What a new workspace begins with. The user can change and delete nearly all of it like his own, so nothing may rely on any of it except `PERMANENT_IDS`. Never change one here: a database that has them
 * already would not notice.
 */
export const STARTING_RECORDS: Readonly<Record<Space, StartingRecords>> = {
  tech: {
    relationshipTypes: KINDS_OF_LINE,
    fields: [TYPE_FIELD],
    choices: TYPES,
    folders: [folder('fol_everything', 'Everything', 0), folder('fol_questions', 'Questions', 1)],
    tableViews: [everything, questions],
  },
  life: {
    relationshipTypes: KINDS_OF_LINE.filter(({ id }) => id !== ASKS_ABOUT_ID),
    fields: [TYPE_FIELD],
    choices: TYPES.filter(({ id }) => id !== QUESTION_TYPE_ID),
    folders: [folder('fol_everything', 'Everything', 0)],
    tableViews: [everything],
  },
};
