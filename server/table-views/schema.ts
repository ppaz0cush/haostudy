import { z } from '@hono/zod-openapi';
import {
  PRIORITIES,
  STATUSES,
  TABLE_PRACTICE_ORDERS,
  TYPE_FIELD_ID,
  type ConceptDefaults,
  type TableView,
} from '@/domain';
import { nameOfChoice, publicName } from '../fields/names';
import { toValues, valuesAnswer, valuesField } from '../fields/values';
import { dates, idList, named, pageOf, pageQuery, versionField } from '../http/schemas';
import type { Complete, Found } from '../shared/selection';
import { filterFields, fromTableFilter, type KnownToPrograms } from './filter';

const columnName = z.string().min(1);
const content = {
  folderId: z.string().meta({ description: 'The folder in which it is a tab' }),
  name: z.string().trim().min(1).meta({ description: 'What the tab says, such as "Kafka weak"' }),
  columns: z.array(columnName).max(100).meta({
    description:
      'The columns from left to right. Ready-made: title, type, topics, status, priority, result, practiced, missed, usedIn, updated, created. For a field of the user, its id or name. The list is replaced as a whole',
  }),
  sortBy: z
    .array(z.strictObject({ column: columnName, descending: z.boolean().optional() }))
    .max(5)
    .meta({ description: 'By the first one, and among equal ones by the next' }),
  practiceOrder: z.enum(TABLE_PRACTICE_ORDERS).meta({
    description:
      'What the button Practice does. random: everything mixed, without what was just practiced. weak: the weakest topics first, and nothing is left out',
  }),
  order: z.number().meta({
    description: 'Its place among the tabs of the folder, lowest first. Can be a decimal',
  }),
};

/** What a concept gets that the user makes in it. */
const newConcepts = {
  newType: z.string().meta({
    description:
      'The type, by name or id, that a new concept gets that the user makes here. An empty text: none in particular. What the filter asks for comes first, here as in the next four',
  }),
  newTopicIds: idList.meta({ description: 'The topics that a new concept gets here' }),
  newPriority: z.enum(PRIORITIES).meta({ description: 'The priority that it gets' }),
  newStatus: z.enum(STATUSES).meta({ description: 'The status that it gets' }),
  newFields: valuesField.meta({
    description:
      'The values in fields of the user that it gets, as `fields` of a concept. The list is replaced as a whole',
  }),
};

const filterAnswer = z.object(filterFields).partial().meta({
  description:
    'Which concepts it shows, with the names of the filters of GET /concepts, which finds the same with them. Only what is set; an empty one shows every concept except templates. What was deleted has its id instead of a name, and a condition about it does nothing until it is back',
});

export const tableViewSchema = named(
  'TableView',
  z
    .object({
      id: z.string(),
      version: versionField,
      ...content,
      filter: filterAnswer,
      newConcepts: z
        .object({
          type: z.string(),
          topicIds: z.array(z.string()),
          priority: z.enum(PRIORITIES),
          status: z.enum(STATUSES),
          fields: valuesAnswer,
        })
        .partial()
        .meta({ description: 'What a concept gets that the user makes here. Only what is set' }),
      ...dates,
    })
    .meta({
      description:
        'A list of concepts with its own filter, sorting and columns: a tab in a folder. It contains no concept, and always shows what fits its filter at that moment',
    }),
  {
    id: 'tbv_weak',
    version: '412-3f9a1c07',
    folderId: 'fol_kafka',
    name: 'Kafka weak',
    filter: { topicIds: ['top_kafka'], result: ['no', 'partly'] },
    columns: ['title', 'result', 'practiced', 'missed'],
    sortBy: [{ column: 'result' }],
    newConcepts: { type: 'question' },
    practiceOrder: 'weak',
    order: 1,
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-20T17:05:12.000Z',
  },
);
export type TableViewAnswer = z.output<typeof tableViewSchema>;
export const tableViewPageSchema = pageOf(tableViewSchema);

export const tableViewQuery = z.strictObject({
  folderId: z.string().optional().meta({ description: 'Only those of this folder' }),
  ...pageQuery,
});
export type TableViewRequest = z.output<typeof tableViewQuery>;

const changeable = z.strictObject({ ...content, ...filterFields, ...newConcepts }).partial();

export const newTableViewSchema = named(
  'NewTableView',
  changeable.extend({ folderId: content.folderId, name: content.name }),
  {
    folderId: 'fol_kafka',
    name: 'Kafka weak',
    topicIds: ['top_kafka'],
    result: ['no', 'partly'],
    columns: ['title', 'result', 'practiced', 'missed'],
  },
);
export type NewTableView = z.output<typeof newTableViewSchema>;

export const tableViewChangeSchema = named(
  'TableViewChange',
  changeable.meta({
    description:
      'Only what is sent changes. A filter that is not sent stays as it is; an empty list or an empty text takes it away',
  }),
  { priority: ['high'] },
);
export type TableViewChange = z.output<typeof tableViewChangeSchema>;

function toNewConcepts(
  { typeId, topicIds, status, priority, values }: ConceptDefaults,
  known: KnownToPrograms,
): TableViewAnswer['newConcepts'] {
  const type = known.choices.get(typeId ?? '');
  const topics = topicIds?.filter((id) => known.topics.has(id)) ?? [];
  const fields = toValues({ values: values ?? {} }, known);
  return {
    ...(type && { type: nameOfChoice(known, type) }),
    ...(topics.length > 0 && { topicIds: topics }),
    ...(priority && { priority }),
    ...(status && { status }),
    ...(fields.length > 0 && { fields }),
  };
}

/** Whether the field of a column exists. */
export const isColumn = (name: string, known: KnownToPrograms): boolean => {
  const own = publicName(name);
  return own === name || (own !== TYPE_FIELD_ID && known.fields.has(own));
};

/** A column of a field that was deleted stays in the record and is not told, because nobody sees it. */
export const toTableView = (
  { version, value }: Found<'tableViews'>,
  known: KnownToPrograms,
): TableViewAnswer => {
  const { id, folderId, name, filter, columns, layout, defaults, practiceOrder, order }: TableView =
    value;
  return {
    id,
    version,
    folderId,
    name,
    filter: fromTableFilter(filter, known),
    columns: columns.filter((column) => isColumn(column, known)).map(publicName),
    sortBy: layout.sorting
      .filter((sorting) => isColumn(sorting.id, known))
      .map((sorting) => ({
        column: publicName(sorting.id),
        ...(sorting.desc && { descending: true }),
      })),
    newConcepts: toNewConcepts(defaults, known),
    practiceOrder,
    order,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  } satisfies Complete<'tableViews', 'layout' | 'defaults'>;
};
