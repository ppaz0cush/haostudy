import { z } from 'zod';
import {
  ANY_DATE,
  BOARD_FIELDS,
  COLORS,
  COMBINATORS,
  DISPLAYS,
  FIELD_HOLDS,
  CONCEPT_FIELDS,
  CONFIDENCE_LEVELS,
  DIFFICULTIES,
  LINK_MATCHES,
  NO_CONDITIONS,
  LINE_STYLES,
  NODE_SHAPES,
  PRIORITIES,
  QUESTION_FIELDS,
  RATINGS,
  RESULTS,
  STATUSES,
  SUBPAGE_SCOPES,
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
const archivable = { archivedAt: date.nullable() };

const tableLayoutSchema = z.object({
  // With a default for the same reason as `advanced` below.
  display: z.enum(DISPLAYS).default('table'),
  sorting: z.array(z.object({ id: z.string(), desc: z.boolean() })),
  hiddenColumns: z.array(z.string()),
  columnOrder: z.array(z.string()),
  columnWidths: z.record(z.string(), z.number()),
  groupBy: z.string().nullable(),
});
/** The advanced filter. */
export const conditionsSchema = <F extends string>(fields: readonly F[]) => {
  const combinator = z.enum(COMBINATORS);
  const rule = z.object({
    field: z.literal(fields),
    operator: z.enum(LINK_MATCHES),
    value: z.array(z.union([z.string(), z.number()])),
    muted: z.boolean(),
  });
  return z.object({
    combinator,
    rules: z.array(
      z.union([z.object({ combinator, rules: z.array(rule) }), rule], {
        error: `is no condition. It needs field (${fields.join(', ')}), operator (${LINK_MATCHES.join(', ')}), value (a list) and muted (true or false)`,
      }),
    ),
  });
};

/** With a default, because the version before does not know it: a view that was saved after going back to it lacks it. */
const advanced = <F extends string>(fields: readonly F[]) =>
  conditionsSchema(fields).default(NO_CONDITIONS);

const day = z.string().nullable();
/** With a default for the same reason. */
const dates = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('any') }),
    z.object({ type: z.literal('last'), days: z.number() }),
    z.object({ type: z.literal('between'), from: day, to: day }),
  ])
  .default(ANY_DATE);

const ruleValue = z.array(z.union([z.string(), z.number()]));
/** A field that does not exist any more, or that only a later version knows, says nothing, so its name can be anything. */
const tableRule = z.object({
  field: z.string(),
  operator: z.enum(TABLE_OPERATORS),
  value: ruleValue,
  muted: z.boolean(),
});
export const tableFilterSchema = z.object({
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
export const tableViewLayoutSchema = z.object({
  sorting: z.array(z.object({ id: z.string(), desc: z.boolean() })),
  columnWidths: z.record(z.string(), z.number()),
});

const savedView = {
  id,
  name: z.string(),
  layout: tableLayoutSchema,
  subpageIds: ids,
  order: z.number(),
  ...timestamps,
};

export const COLLECTION_SCHEMAS = {
  topics: z.object({
    id,
    name: z.string(),
    description: z.string(),
    color: z.enum(COLORS),
    parentId: id.nullable(),
    fundamentalConceptIds: ids,
    order: z.number(),
    ...timestamps,
  }),
  subpages: z.object({
    id,
    scope: z.enum(SUBPAGE_SCOPES),
    parentId: id.nullable(),
    name: z.string(),
    order: z.number(),
    ...timestamps,
  }),
  concepts: z.object({
    id,
    title: z.string(),
    description: z.string(),
    topicIds: ids,
    subpageIds: ids,
    status: z.enum(STATUSES),
    priority: z.enum(PRIORITIES),
    documentId: id.nullable(),
    ...archivable,
    typeId: id.nullable(),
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
  boards: z.object({
    id,
    name: z.string(),
    description: z.string(),
    topicIds: ids,
    subpageIds: ids,
    priority: z.enum(PRIORITIES),
    hiddenRelationshipIds: ids,
    drawingIds: ids.max(1),
    isMindmap: z.boolean(),
    ...editableTimestamps,
  }),
  boardFrames: z.object({
    id,
    boardId: id,
    title: z.string(),
    color: z.enum(COLORS),
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
    ...timestamps,
  }),
  boardNodes: z.object({
    id,
    boardId: id,
    conceptId: id,
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
    shape: z.enum(NODE_SHAPES),
    color: z.enum(COLORS).nullable(),
    frameId: id.nullable(),
    ...timestamps,
  }),
  questions: z.object({
    id,
    title: z.string(),
    note: z.string(),
    answerDocumentId: id.nullable(),
    topicIds: ids,
    subpageIds: ids,
    conceptIds: ids,
    status: z.enum(STATUSES),
    priority: z.enum(PRIORITIES),
    difficulty: z.enum(DIFFICULTIES),
    confidence: z.literal(CONFIDENCE_LEVELS).nullable(),
    lastReviewedAt: date.nullable(),
    reviewCount: z.number(),
    ...archivable,
    ...editableTimestamps,
  }),
  questionReviews: z.object({
    id,
    questionId: id,
    reviewedAt: date,
    confidence: z.literal(CONFIDENCE_LEVELS),
    previousConfidence: z.literal(CONFIDENCE_LEVELS).nullable(),
  }),
  attempts: z.object({
    id,
    questionId: id,
    documentId: id.nullable(),
    reviewId: id.nullable(),
    plannedMinutes: z.int().min(1).nullable(),
    seconds: z.int().min(0),
    ...timestamps,
  }),
  savedViews: z.discriminatedUnion('scope', [
    z.object({
      ...savedView,
      scope: z.literal('concepts'),
      filter: z.object({
        text: z.string(),
        topicIds: z.array(id),
        topicMatch: z.enum(LINK_MATCHES),
        statuses: z.array(z.enum(STATUSES)),
        priorities: z.array(z.enum(PRIORITIES)),
        document: z.enum(['any', 'with', 'without']),
        connections: z.enum(['any', 'isolated']),
        updated: dates,
        created: dates,
        archived: z.boolean(),
        advanced: advanced(CONCEPT_FIELDS),
      }),
    }),
    z.object({
      ...savedView,
      scope: z.literal('questions'),
      filter: z.object({
        text: z.string(),
        topicIds: z.array(id),
        topicMatch: z.enum(LINK_MATCHES),
        conceptIds: z.array(id),
        conceptMatch: z.enum(LINK_MATCHES),
        statuses: z.array(z.enum(STATUSES)),
        priorities: z.array(z.enum(PRIORITIES)),
        confidences: z.array(z.literal([0, ...CONFIDENCE_LEVELS])),
        notReviewedForDays: z.number().nullable(),
        answer: z.enum(['any', 'with', 'without']),
        updated: dates,
        created: dates,
        archived: z.boolean(),
        advanced: advanced(QUESTION_FIELDS),
      }),
    }),
    z.object({
      ...savedView,
      scope: z.literal('boards'),
      filter: z.object({
        text: z.string(),
        topicIds: z.array(id),
        topicMatch: z.enum(LINK_MATCHES),
        conceptIds: z.array(id),
        conceptMatch: z.enum(LINK_MATCHES),
        // The version before this filter saves views without it, if somebody goes back to that one.
        priorities: z.array(z.enum(PRIORITIES)).default([]),
        updated: dates,
        created: dates,
        advanced: advanced(BOARD_FIELDS),
      }),
    }),
  ]),
  templates: z.object({
    id,
    name: z.string(),
    documentId: id.nullable(),
    topicIds: ids,
    order: z.number(),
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
    rating: z.enum(RATINGS).nullable(),
    previousRating: z.enum(RATINGS).nullable(),
    documentId: id.nullable(),
    seconds: z.int().min(0).nullable(),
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
