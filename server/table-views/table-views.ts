import {
  createTableView,
  deleteTableView,
  moveTableView,
  nameOfField,
  tableFields,
  TYPE_FIELD_ID,
  updateTableView,
  type ConceptDefaults,
  type Id,
  type TableView,
  type TableViewPatch,
} from '@/domain';
import { findChoice, findOwnField } from '../fields/names';
import { readValues } from '../fields/values';
import { ApiError } from '../http/errors';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { toPage, type Page } from '../shared/pages';
import { read } from '../shared/read';
import { notFound, requireReferences } from '../shared/references';
import { all, select, isOneOf, withIds, type Found } from '../shared/selection';
import { type RecordStep, type Step } from '../shared/steps';
import { differing, type WorkingCopy } from '../shared/working-copy';
import { spaceIn } from '../workspaces/spaces';
import {
  conceptsIn,
  splitFilter,
  toTableFilter,
  type KnownToFilters,
  type KnownToPrograms,
} from './filter';
import {
  isColumn,
  toTableView,
  type NewTableView,
  type TableViewAnswer,
  type TableViewChange,
  type TableViewRequest,
} from './schema';

const byId = <T>(found: readonly { id: Id; value: T }[]): Map<Id, T> =>
  new Map(found.map(({ id, value }) => [id, value]));

/** What filters and columns can name, together with what else is asked. */
export async function readNames(db: D1Database): Promise<KnownToPrograms> {
  const { fields, choices, topics } = await read(db, NAMES);
  return {
    fields: byId(fields),
    choices: byId(choices),
    topics: byId(topics),
    isPracticed: spaceIn(db) !== 'life',
  };
}
const NAMES = { fields: all('fields'), choices: all('choices'), topics: all('topics') };

async function readTableViews(db: D1Database): Promise<TableViewAnswer[]> {
  const [known, { views, folders }] = await Promise.all([
    readNames(db),
    read(db, { views: all('tableViews'), folders: all('folders') }),
  ]);
  const places = new Map(folders.map(({ id, value }) => [id, value.order]));
  const placeOf = ({ value: { folderId } }: Found<'tableViews'>) => places.get(folderId) ?? 0;
  return views
    .toSorted(
      (a, b) =>
        placeOf(a) - placeOf(b) ||
        a.value.folderId.localeCompare(b.value.folderId) ||
        a.value.order - b.value.order ||
        a.value.name.localeCompare(b.value.name),
    )
    .map((view) => toTableView(view, known));
}

export async function listTableViews(
  db: D1Database,
  { folderId, limit, offset }: TableViewRequest,
): Promise<Page<TableViewAnswer>> {
  const views = (await readTableViews(db)).filter(
    (view) => folderId === undefined || view.folderId === folderId,
  );
  return toPage(views.slice(offset, offset + limit), views.length, offset);
}

export async function getTableView(db: D1Database, id: Id): Promise<TableViewAnswer> {
  const view = (await readTableViews(db)).find((one) => one.id === id);
  if (!view) throw notFound('tableViews', id);
  return view;
}

const knownIn = (copy: WorkingCopy): KnownToFilters => ({
  fields: new Map(copy.list('fields').map((field) => [field.id, field])),
  choices: new Map(copy.list('choices').map((choice) => [choice.id, choice])),
  topics: new Map(copy.list('topics').map((topic) => [topic.id, topic])),
  isPracticed: copy.space !== 'life',
  concepts: new Set(copy.list('concepts').map(({ id }) => id)),
});

/** A name that programs use for a column, as the table view has it. */
function toColumn(given: string, known: KnownToPrograms, at: string): string {
  const ready = tableFields([], known.isPracticed).find(({ name }) => name === given.trim());
  if (ready?.isColumn) return ready.name;
  try {
    return nameOfField(findOwnField(known, given, at).id);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    const names = tableFields([], known.isPracticed).flatMap((one) =>
      one.isColumn ? one.name : [],
    );
    throw new ApiError(error.code, `${error.message}. Ready-made: ${names.join(', ')}`);
  }
}

/** The columns in this order. Those of fields that were deleted stay at the end: nobody was told about them, and they are there again when the field comes back. */
function toColumns(given: readonly string[], known: KnownToPrograms, before: readonly string[]) {
  const wanted = given.map((name, index) => toColumn(name, known, `body.columns.${index}`));
  const unseen = before.filter((name) => !isColumn(name, known));
  return [...new Set([...wanted, ...unseen])];
}

function toDefaults(
  { newType, newTopicIds, newPriority, newStatus, newFields }: TableViewChange,
  known: KnownToPrograms,
  before: ConceptDefaults,
): ConceptDefaults {
  const typeId =
    newType === undefined
      ? before.typeId
      : newType.trim()
        ? findChoice(known, TYPE_FIELD_ID, newType, 'body.newType').id
        : undefined;
  const values = newFields
    ? Object.fromEntries(
        readValues(newFields, known, 'newFields').flatMap(([id, value]) =>
          value === undefined ? [] : [[id, value]],
        ),
      )
    : before.values;
  const topicIds = newTopicIds ?? before.topicIds;
  const priority = newPriority ?? before.priority;
  const status = newStatus ?? before.status;
  return {
    ...(status && { status }),
    ...(typeId && { typeId }),
    ...(topicIds && topicIds.length > 0 && { topicIds }),
    ...(priority && { priority }),
    ...(values && Object.keys(values).length > 0 && { values }),
  };
}

/** What was given, as the record has it. Everything else stays as it was `before`. */
function patchOf(
  given: TableViewChange,
  known: KnownToFilters,
  before?: TableView,
): TableViewPatch {
  const [filter, { name, columns, sortBy, practiceOrder, order, ...defaults }] = splitFilter(given);
  const hasDefaults = Object.entries(defaults).some(
    ([field, value]) => field.startsWith('new') && value !== undefined,
  );
  return {
    ...(name !== undefined && { name }),
    ...(Object.keys(filter).length > 0 && {
      filter: toTableFilter(filter, known, before?.filter),
    }),
    ...(columns && { columns: toColumns(columns, known, before?.columns ?? []) }),
    ...(sortBy && {
      layout: {
        columnWidths: before?.layout.columnWidths ?? {},
        sorting: sortBy.map(({ column, descending = false }, index) => ({
          id: toColumn(column, known, `body.sortBy.${index}.column`),
          desc: descending,
        })),
      },
    }),
    ...(hasDefaults && { defaults: toDefaults(defaults, known, before?.defaults ?? {}) }),
    ...(practiceOrder && { practiceOrder }),
    ...(order !== undefined && { order }),
  };
}

const toLoad = (given: TableViewChange) => [
  ...Object.values(NAMES),
  all('folders'),
  all('tableViews'),
  withIds('concepts', conceptsIn(given)),
];

export const newTableView = ({ folderId, ...draft }: NewTableView): Step<TableViewAnswer> => ({
  load: toLoad(draft),
  change: (copy) => {
    const known = knownIn(copy);
    requireReferences(copy, 'folders', 'body.folderId', [folderId]);
    requireReferences(copy, 'topics', 'body.newTopicIds', draft.newTopicIds);
    const patch = patchOf(draft, known);
    const { id } = createTableView(copy, { ...patch, folderId, name: draft.name })!;
    return toTableView(copy.found('tableViews', id), known);
  },
});

export const addTableView = (editor: Editor, draft: NewTableView): Promise<TableViewAnswer> =>
  edit(editor, newTableView(draft));

export const tableViewChange = (
  id: Id,
  { folderId, ...change }: TableViewChange,
): RecordStep<'tableViews', TableViewAnswer> => ({
  table: 'tableViews',
  id,
  load: toLoad(change),
  change: (copy, view) => {
    const known = knownIn(copy);
    requireReferences(copy, 'folders', 'body.folderId', folderId ? [folderId] : []);
    requireReferences(copy, 'topics', 'body.newTopicIds', change.newTopicIds);
    if (folderId) moveTableView(copy, id, folderId);
    // Another folder gives it another place, and then the old one is a change again.
    const patch = differing(copy.get('tableViews', id)!, patchOf(change, known, view));
    if (patch) updateTableView(copy, id, patch);
    return toTableView(copy.found('tableViews', id), known);
  },
});

export const changeTableView = (
  editor: Editor,
  id: Id,
  change: TableViewChange,
): Promise<TableViewAnswer> => editRecord(editor, tableViewChange(id, change));

export const removalOfTableViews = (ids: readonly Id[]): Removal => ({
  load: [select('tableViews', isOneOf('t.id', ids))],
  change: (copy) => ids.forEach((id) => deleteTableView(copy, id)),
});

export const removeTableView = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'tableViews', id, removalOfTableViews([id]));
