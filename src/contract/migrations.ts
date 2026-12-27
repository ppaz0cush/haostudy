import {
  COLLECTION_NAMES,
  STARTING_TEMPLATE_TEXTS,
  STARTING_TEMPLATES,
  type CollectionName,
  type RichDocument,
} from '@/domain';
import type { TableName, WorkspaceCollections, WorkspaceSnapshot } from './stored';

export interface Migration {
  /** The schema version that this migration produces. */
  version: number;
  description: string;
  /** Turns one stored record of the previous version into the new shape. */
  // Old shapes are by definition not described by the current types.
  // oxlint-disable-next-line typescript/no-explicit-any
  tables: Partial<Record<TableName, (record: any) => unknown>>;
  /**
   * What everybody gets once, with this version. It needs fixed ids and dates, because the database adds the same with a
   * migration of its own. Whoever deletes it does not get it again.
   */
  adds?: { collections: Partial<WorkspaceCollections>; documents: readonly RichDocument[] };
}

/** Keeps a value that is there: data put aside by an older version can contain newer records. */
const addDatesSetAt = (record: object) => ({ datesSetAt: null, ...record });

const addSubpageIds = (record: object) => ({ subpageIds: [], ...record });

const NEW_STATUS_NAMES = new Map([
  ['not-started', 'new'],
  ['needs-review', 'editing'],
]);
const renameStatus = (status: string) => NEW_STATUS_NAMES.get(status) ?? status;

interface ViewBeforeVersion5 {
  filter?: { statuses?: string[]; difficulties?: string[] };
  layout?: {
    sorting?: { id: string }[];
    hiddenColumns?: string[];
    columnOrder?: string[];
    columnWidths?: Record<string, number>;
    groupBy?: string | null;
  };
}

/** Uses the new statuses, and forgets the difficulty, which is no longer a column or a filter. */
function upgradeView({ filter = {}, layout = {}, ...view }: ViewBeforeVersion5) {
  const { difficulties: _, ...filters } = filter;
  const { difficulty: __, ...columnWidths } = layout.columnWidths ?? {};
  const isKept = (columnId: string) => columnId !== 'difficulty';
  return {
    ...view,
    filter: filters.statuses
      ? { ...filters, statuses: filters.statuses.map(renameStatus) }
      : filters,
    layout: {
      ...layout,
      sorting: (layout.sorting ?? []).filter(({ id }) => isKept(id)),
      hiddenColumns: (layout.hiddenColumns ?? []).filter(isKept),
      columnOrder: (layout.columnOrder ?? []).filter(isKept),
      columnWidths,
      groupBy: layout.groupBy && isKept(layout.groupBy) ? layout.groupBy : null,
    },
  };
}

/**
 * Append-only. Each entry upgrades both the browser database and backup files, so data written
 * by any earlier version stays readable. Version 1 is the initial schema.
 */
const MIGRATIONS: readonly Migration[] = [
  {
    version: 2,
    description: 'Documents can contain drawings, which are stored on their own',
    tables: {},
  },
  {
    version: 3,
    description: 'Concepts, questions and boards note when their dates were set by hand',
    tables: { concepts: addDatesSetAt, questions: addDatesSetAt, boards: addDatesSetAt },
  },
  {
    version: 4,
    description: 'Questions have a note',
    tables: { questions: (record: object) => ({ note: '', ...record }) },
  },
  {
    version: 5,
    description: 'Concepts are new, editing, learning or solid; views ignore the difficulty',
    tables: {
      concepts: (record: { status?: string }) =>
        record.status ? { ...record, status: renameStatus(record.status) } : record,
      savedViews: upgradeView,
    },
  },
  {
    version: 6,
    description: 'Questions have a status',
    tables: {
      questions: (record: object) => ({ status: 'new', ...record }),
      // The tables would do without this, but a restored backup is checked for completeness.
      savedViews: (view: { scope?: string; filter?: object }) =>
        view.scope === 'questions' ? { ...view, filter: { statuses: [], ...view.filter } } : view,
    },
  },
  {
    version: 7,
    description: 'There are templates to start a text with, and four of them in the beginning',
    tables: {},
    adds: {
      collections: { templates: [...STARTING_TEMPLATES] },
      documents: STARTING_TEMPLATE_TEXTS,
    },
  },
  {
    version: 8,
    description: 'Questions have links and attempts',
    tables: { questions: (record: object) => ({ references: [], ...record }) },
  },
  {
    version: 9,
    description: 'Views can also show what does not have a topic or concept, or has none at all',
    tables: {
      savedViews: (view: { scope?: string; filter?: object }) => ({
        ...view,
        filter: {
          topicMatch: 'any',
          ...(view.scope === 'questions' && { conceptMatch: 'any' }),
          ...view.filter,
        },
      }),
    },
  },
  {
    version: 10,
    description: 'Views have an advanced filter, with conditions that are joined by "and" or "or"',
    tables: {
      savedViews: (view: { filter?: object }) => ({
        ...view,
        filter: { advanced: { combinator: 'and', rules: [] }, ...view.filter },
      }),
    },
  },
  {
    version: 11,
    description: 'Views of the boards can be saved as well',
    tables: {},
  },
  {
    version: 12,
    description: 'Knowledge, Questions and Boards have pages in them, with views of their own',
    tables: {
      concepts: addSubpageIds,
      questions: addSubpageIds,
      boards: addSubpageIds,
      savedViews: addSubpageIds,
    },
  },
];

const INITIAL_SCHEMA_VERSION = 1;

export const currentSchemaVersion = (migrations: readonly Migration[] = MIGRATIONS): number =>
  migrations.at(-1)?.version ?? INITIAL_SCHEMA_VERSION;

/** Upgrades a single record, for changes that were journaled by an older version. */
export const migrateRecord = (
  table: TableName,
  record: object,
  fromVersion: number,
  migrations: readonly Migration[] = MIGRATIONS,
): object =>
  migrations
    .filter(({ version }) => version > fromVersion)
    .reduce((current, { tables }) => (tables[table]?.(current) as object) ?? current, record);

/** Upgrades a change that was put aside by an older version, together with what it was based on. */
export const migrateChange = <
  C extends {
    table: TableName;
    value: object | null;
    base?: object | undefined;
    last?: object | undefined;
  },
>(
  change: C,
  fromVersion: number,
  migrations: readonly Migration[] = MIGRATIONS,
): C => {
  const upgrade = (record: object) => migrateRecord(change.table, record, fromVersion, migrations);
  return {
    ...change,
    value: change.value && upgrade(change.value),
    base: change.base && upgrade(change.base),
    ...(change.last && { last: upgrade(change.last) }),
  };
};

/** Data put aside by an older version can contain newer records, which stay as they are. */
const addMissing = <T extends { id: string }>(
  records: readonly T[],
  added: readonly T[] = [],
): T[] => {
  const ids = new Set(records.map(({ id }) => id));
  return [...records, ...added.filter(({ id }) => !ids.has(id))];
};

export function migrateSnapshot(
  snapshot: WorkspaceSnapshot,
  fromVersion: number,
  migrations: readonly Migration[] = MIGRATIONS,
): WorkspaceSnapshot {
  let { documents, attachments } = snapshot;
  // Collections that came later were empty.
  let collections: WorkspaceCollections = {
    ...Object.fromEntries(COLLECTION_NAMES.map((name) => [name, []])),
    ...snapshot.collections,
  };
  // Snapshots from before version 2 have none.
  let drawings = (snapshot as Partial<WorkspaceSnapshot>).drawings ?? [];
  for (const { version, tables, adds } of migrations) {
    if (version <= fromVersion) continue;
    collections = Object.fromEntries(
      Object.entries(collections).map(([name, records]) => {
        const upgrade = tables[name as TableName];
        const upgraded = upgrade ? (records.map(upgrade) as typeof records) : records;
        return [
          name,
          addMissing<{ id: string }>(upgraded, adds?.collections[name as CollectionName]),
        ];
      }),
    ) as unknown as WorkspaceCollections;
    if (tables.documents) documents = documents.map(tables.documents) as typeof documents;
    documents = addMissing(documents, adds?.documents);
    if (tables.drawings) drawings = drawings.map(tables.drawings) as typeof drawings;
    if (tables.attachments) attachments = attachments.map(tables.attachments) as typeof attachments;
  }
  return { collections, documents, drawings, attachments };
}
