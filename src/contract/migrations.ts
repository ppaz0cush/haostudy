import {
  ANY_DATE,
  COLLECTION_NAMES,
  STARTING_TEMPLATE_TEXTS,
  STARTING_TEMPLATES,
  type CollectionName,
  type RichDocument,
  type SavedView,
} from '@/domain';
import type { TableName, WorkspaceCollections, WorkspaceSnapshot } from './stored';

interface Added {
  collections: Partial<WorkspaceCollections>;
  documents: readonly RichDocument[];
}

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
   * migration of its own. Whoever deletes it does not get it again. A function when it depends on what is there.
   */
  adds?: Added | ((collections: WorkspaceCollections) => Added);
}

/** Keeps a value that is there: data put aside by an older version can contain newer records. */
const addDatesSetAt = (record: object) => ({ datesSetAt: null, ...record });

const addSubpageIds = (record: object) => ({ subpageIds: [], ...record });

const withoutReferences = (record: { references?: unknown }): object => {
  const { references: _, ...rest } = record;
  return rest;
};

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

const ANY_TOPIC = { text: '', topicIds: [], topicMatch: 'any' } as const;
const NO_RULES = { combinator: 'and', rules: [] } as const;
/** As it was in version 13: how each table looked before the user changed anything. */
const FIRST_VIEWS = {
  concepts: {
    filter: {
      ...ANY_TOPIC,
      statuses: [],
      priorities: [],
      document: 'any',
      connections: 'any',
      archived: false,
      advanced: NO_RULES,
    },
    sorting: [{ id: 'title', desc: false }],
    hiddenColumns: ['description', 'created'],
    hiddenOnSubpages: ['description', 'subpages', 'created'],
  },
  questions: {
    filter: {
      ...ANY_TOPIC,
      conceptIds: [],
      conceptMatch: 'any',
      statuses: [],
      priorities: [],
      confidences: [],
      notReviewedForDays: null,
      answer: 'any',
      archived: false,
      advanced: NO_RULES,
    },
    sorting: [{ id: 'created', desc: true }],
    hiddenColumns: ['concepts', 'reviews', 'updated'],
    hiddenOnSubpages: ['subpages', 'concepts', 'reviews', 'updated'],
  },
  boards: {
    filter: { ...ANY_TOPIC, conceptIds: [], conceptMatch: 'any', advanced: NO_RULES },
    sorting: [{ id: 'updated', desc: true }],
    hiddenColumns: [],
    hiddenOnSubpages: ['subpages'],
  },
} as const;

/** For every page that has saved views, in front of them. The others do not need one yet. */
function addFirstViews({ savedViews }: WorkspaceCollections): Added {
  const at = '2026-12-27T00:00:00.000Z';
  const places = Map.groupBy(
    savedViews.flatMap(({ scope, subpageIds, order }) =>
      (subpageIds.length > 0 ? subpageIds : [null]).map((subpageId) => ({
        scope,
        subpageId,
        order,
      })),
    ),
    ({ scope, subpageId }) => `${scope} ${subpageId}`,
  );
  const added = [...places.values()].map((views) => {
    const { scope, subpageId } = views[0]!;
    const { filter, sorting, hiddenColumns, hiddenOnSubpages } = FIRST_VIEWS[scope];
    return {
      id: `viw_all_${subpageId ?? scope}`,
      scope,
      name: 'All',
      filter,
      layout: {
        sorting,
        hiddenColumns: subpageId ? hiddenOnSubpages : hiddenColumns,
        columnOrder: [],
        columnWidths: {},
        groupBy: null,
      },
      subpageIds: subpageId ? [subpageId] : [],
      order: Math.min(...views.map(({ order }) => order)) - 1,
      createdAt: at,
      updatedAt: at,
    };
  });
  return { collections: { savedViews: added as unknown as SavedView[] }, documents: [] };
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
  {
    version: 13,
    description: 'The first view of a page, with everything on it, is a view like any other',
    tables: {},
    adds: addFirstViews,
  },
  {
    version: 14,
    description: 'Concepts and questions have no references to other websites any more',
    tables: { concepts: withoutReferences, questions: withoutReferences },
  },
  {
    version: 15,
    description: 'Boards have a priority, and their views a filter for it',
    tables: {
      boards: (record: object) => ({ priority: 'low', ...record }),
      savedViews: (view: { scope?: string; filter?: object }) =>
        view.scope === 'boards' ? { ...view, filter: { priorities: [], ...view.filter } } : view,
    },
  },
  {
    version: 16,
    description: 'Boards have frames, and a concept on a board can be in one of them',
    tables: { boardNodes: (node: object) => ({ frameId: null, ...node }) },
  },
  {
    version: 17,
    description: 'A board can be a drawing',
    tables: { boards: (board: object) => ({ drawingIds: [], ...board }) },
  },
  {
    version: 18,
    description: 'A view can show its rows as cards in columns',
    tables: {
      savedViews: (view: { layout?: object }) => ({
        ...view,
        ...(view.layout && { layout: { display: 'table', ...view.layout } }),
      }),
    },
  },
  {
    version: 19,
    description: 'Views have filters for dates, and templates have topics',
    tables: {
      savedViews: (view: { filter?: object }) => ({
        ...view,
        ...(view.filter && { filter: { updated: ANY_DATE, created: ANY_DATE, ...view.filter } }),
      }),
      templates: (template: object) => ({ topicIds: [], ...template }),
    },
  },
  {
    version: 20,
    description: 'A board can be a mindmap',
    tables: { boards: (board: object) => ({ isMindmap: false, ...board }) },
  },
  {
    version: 21,
    // What these begin with is not here but in STARTING_RECORDS, because the workspaces from before never have it.
    description: 'Tech and Life, with types, fields, folders, table views and results of practice',
    tables: {
      concepts: (concept: object) => ({
        typeId: null,
        missed: '',
        lastResult: null,
        practicedAt: null,
        practiceCount: 0,
        values: {},
        ...concept,
      }),
      topics: (topic: object) => ({ parentId: null, ...topic }),
      relationships: (relationship: object) => ({ note: '', ...relationship }),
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
  for (const { version, tables, adds: added } of migrations) {
    if (version <= fromVersion) continue;
    const adds = typeof added === 'function' ? added(collections) : added;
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
