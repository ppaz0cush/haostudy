import { z } from 'zod';
import {
  COLORS,
  COMBINATORS,
  FIELD_HOLDS,
  LINK_MATCHES,
  LINE_STYLES,
  PRIORITIES,
  RATINGS,
  RESULTS,
  STATUSES,
  TABLE_OPERATORS,
  TABLE_PRACTICE_ORDERS,
  type CollectionName,
  type Collections,
  type DocBlock,
  type Drawing,
  type RichDocument,
  type ConceptDefaults,
  type TableFilter,
} from '@/domain';

// Zod is faster when it may write code of its own, but the security policy of the page forbids that (public/_headers).
z.config({ jitless: true });

/**
 * Runtime checks for data that comes from outside the app, i.e. backup files. The `satisfies`
 * clauses make the compiler report a schema that no longer matches its entity.
 */
const id = z.string().min(1);
const ids = z.array(id);
const date = z.iso.datetime();
const timestamps = { createdAt: date, updatedAt: date };
const editableTimestamps = { ...timestamps, datesSetAt: date.nullable() };

const day = z.string().nullable();
const dates = z.discriminatedUnion('type', [
  z.object({ type: z.literal('any') }),
  z.object({ type: z.literal('last'), days: z.number() }),
  z.object({ type: z.literal('between'), from: day, to: day }),
]);

const ruleValue = z.array(z.union([z.string(), z.number()]));
/** A field that does not exist any more, or that only a later version knows, says nothing, so its name can be anything. */
const tableRule = z.object({
  field: z.string(),
  operator: z.enum(TABLE_OPERATORS),
  value: ruleValue,
  muted: z.boolean(),
});
const tableFilterSchema = z.object({
  text: z.string(),
  topicIds: z.array(id),
  topicMatch: z.enum(LINK_MATCHES),
  typeIds: z.array(id),
  statuses: z.array(z.enum(STATUSES)),
  priorities: z.array(z.enum(PRIORITIES)),
  results: z.array(z.enum(RESULTS)),
  updated: dates,
  created: dates,
  practiced: dates,
  rules: z.array(tableRule).optional(),
  advanced: z.object({
    combinator: z.enum(COMBINATORS),
    rules: z.array(
      z.union([
        z.object({
          combinator: z.enum(COMBINATORS),
          negated: z.boolean(),
          rules: z.array(tableRule),
        }),
        tableRule,
      ]),
    ),
  }),
}) satisfies z.ZodType<TableFilter>;
const conceptDefaultsSchema = z.object({
  typeId: id.nullable().optional(),
  topicIds: ids.optional(),
  status: z.enum(STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  values: z.record(id, z.union([ids, z.string(), z.number()])).optional(),
}) satisfies z.ZodType<ConceptDefaults>;
const tableViewLayoutSchema = z.object({
  sorting: z.array(z.object({ id: z.string(), desc: z.boolean() })),
  columnWidths: z.record(z.string(), z.number()),
});

export const COLLECTION_SCHEMAS = {
  topics: z.object({
    id,
    name: z.string(),
    color: z.enum(COLORS),
    parentId: id.nullable(),
    order: z.number(),
    ...timestamps,
  }),
  concepts: z.object({
    id,
    title: z.string(),
    typeId: id.nullable(),
    topicIds: ids,
    status: z.enum(STATUSES),
    priority: z.enum(PRIORITIES),
    documentId: id.nullable(),
    otherNames: z.array(z.string()),
    missed: z.string(),
    lastResult: z.enum(RATINGS).nullable(),
    practicedAt: date.nullable(),
    practiceCount: z.int().min(0),
    values: z.record(id, z.union([ids, z.string(), z.number()])),
    ...editableTimestamps,
  }),
  relationshipTypes: z.object({
    id,
    name: z.string(),
    inverseName: z.string(),
    directed: z.boolean(),
    color: z.enum(COLORS),
    line: z.enum(LINE_STYLES),
    order: z.number(),
    ...timestamps,
  }),
  relationships: z.object({
    id,
    sourceId: id,
    targetId: id,
    typeId: id,
    directed: z.boolean(),
    label: z.string(),
    note: z.string(),
    ...timestamps,
  }),
  fields: z.object({
    id,
    name: z.string(),
    holds: z.enum(FIELD_HOLDS),
    isMultiple: z.boolean(),
    order: z.number(),
    ...timestamps,
  }),
  choices: z.object({
    id,
    fieldId: id,
    name: z.string(),
    color: z.enum(COLORS),
    order: z.number(),
    ...timestamps,
  }),
  folders: z.object({
    id,
    name: z.string(),
    parentId: id.nullable(),
    order: z.number(),
    ...timestamps,
  }),
  tableViews: z.object({
    id,
    folderId: id,
    name: z.string(),
    filter: tableFilterSchema,
    columns: z.array(z.string()),
    layout: tableViewLayoutSchema,
    defaults: conceptDefaultsSchema,
    practiceOrder: z.enum(TABLE_PRACTICE_ORDERS),
    order: z.number(),
    ...timestamps,
  }),
  practiceResults: z.object({
    id,
    conceptId: id,
    practicedAt: date,
    rating: z.enum(RATINGS),
    previousRating: z.enum(RATINGS).nullable(),
    ...timestamps,
  }),
} satisfies { [K in CollectionName]: z.ZodType<Collections[K]> };

/** Blocks belong to the editor and may contain types this version does not know. */
const block: z.ZodType<DocBlock> = z.lazy(() =>
  z.looseObject({
    id: z.string(),
    type: z.string(),
    props: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]).optional()),
    children: z.array(block),
  }),
) as z.ZodType<DocBlock>;

export const documentSchema = z.object({
  id,
  format: z.literal('blocks'),
  formatVersion: z.literal(1),
  blocks: z.array(block),
  plainText: z.string(),
  ...timestamps,
}) satisfies z.ZodType<RichDocument>;

const drawingContent = z.object({
  format: z.string(),
  formatVersion: z.number(),
  scene: z.json(),
  files: z.record(z.string(), id),
  plainText: z.string(),
});

export const drawingSchema = z.object({
  id,
  content: drawingContent,
  preview: z
    .object({ attachmentId: id, width: z.number(), height: z.number(), contentKey: z.string() })
    .nullable(),
  conflicts: z.array(drawingContent),
  ...timestamps,
}) satisfies z.ZodType<Drawing>;
