import { z } from '@hono/zod-openapi';
import {
  ACTIVITY_TYPES,
  JOB_STATES,
  STAY_REASONS,
  type ActivityChange,
  type AiJob,
  type AiJobChanges,
  type AiJobPage,
  type UndoProgress,
} from '@/contract';
import { named, pageOf } from '../http/schemas';
import { renamedSchema } from '../shared/names';

/** With `nullable`, the document would say that a schema with a name is always allowed to be null. */
const orNull = <T extends z.ZodType>(schema: T) => z.union([schema, z.null()]);

/** Which jobs a list has. */
export const jobFilter = {
  actor: z.string().optional().meta({
    description:
      'Only what this AI or program has changed, undone or brought back, with its name as in `actor` of a job',
    example: 'AI: Claude',
  }),
  record: z.string().optional().meta({
    description:
      'The id of a concept or anything else: only jobs that have changed it, its text, or a drawing in its text',
    example: 'cpt_redis',
  }),
};

const called = z.object({
  type: z.enum(ACTIVITY_TYPES),
  id: z.string(),
  title: z.string().meta({
    description:
      'The beginning of its title. What has none is called like what it belongs to, and a connection "Kafka → Redis"',
  }),
  exists: z.boolean().meta({ description: 'Whether it is there now' }),
});
const exampleThing: AiJob['things'][number] = {
  type: 'concept',
  id: 'cpt_flash_sale',
  title: 'Flash sale',
  exists: true,
  of: null,
};
const thing = named(
  'ActivityThing',
  called.extend({
    of: called.nullable().meta({
      description:
        'Where to find what has no page of its own: a text at its concept, a choice at its field',
    }),
  }),
  exampleThing,
);

/** How many of each kind. */
const counts = named('ActivityCounts', z.partialRecord(z.enum(ACTIVITY_TYPES), z.int()), {
  concept: 2,
});

const example: AiJob = {
  id: 'job_5b0f6a52-1f0e-4a3c-8a44-0a1de1d0c7b2',
  actor: 'AI: Claude',
  title: 'Concepts about Kafka',
  startedAt: '2026-12-20T17:05:12.000Z',
  changedAt: '2026-12-20T17:06:40.000Z',
  undoneAt: null,
  undoneBy: null,
  broughtBackAt: null,
  broughtBackBy: null,
  state: 'done',
  canUndo: true,
  canBringBack: false,
  created: { folder: 1, concept: 12 },
  changed: { concept: 1 },
  deleted: {},
  stayCount: 0,
  things: [exampleThing],
};

const jobSchema = named(
  'AiJob',
  z.object({
    id: z.string(),
    actor: z.string().meta({ description: 'Which AI or key' }),
    title: z.string().meta({
      description: 'What the user has asked for. Empty when the program has not said it',
    }),
    startedAt: z.string(),
    changedAt: z.string(),
    undoneAt: z.string().nullable(),
    undoneBy: z.string().nullable().meta({
      description: 'Who has done that: an AI or key as in `actor`, or a browser of the user',
    }),
    broughtBackAt: z.string().nullable().meta({
      description: 'When it was brought back, unless it was undone again since',
    }),
    broughtBackBy: z.string().nullable(),
    state: z.enum(JOB_STATES).meta({
      description:
        'partly_undone: something has stayed, or it takes another request. Undoing it again takes back what is possible by now',
    }),
    canUndo: z.boolean().meta({ description: 'After a year, nothing can be undone any more' }),
    canBringBack: z.boolean(),
    created: counts,
    changed: counts,
    deleted: counts,
    stayCount: z.int().meta({ description: 'How many of them have stayed when it was undone' }),
    things: z.array(thing).meta({ description: 'The most important ones, at most five' }),
  }),
  example,
);
export const jobPageSchema: z.ZodType<AiJobPage> = pageOf(jobSchema);

const staySchema = named(
  'ActivityStay',
  z.object({
    because: z.enum(STAY_REASONS).meta({
      description:
        'changed: somebody has changed it since. needed: something that stays needs it. deleted: it is gone, or what it belongs to. missing: the earlier version is not there any more',
    }),
    fields: z.array(z.string()).meta({ description: 'The fields that stay, if not all of it' }),
    blockIds: z.array(z.string()).meta({ description: 'Of a text, the blocks that stay' }),
    excerpts: z.array(z.string()).meta({ description: 'How the first of these blocks begin' }),
    neededBy: orNull(thing),
    job: z.object({ id: z.string(), actor: z.string(), title: z.string() }).nullable().meta({
      description:
        'The other job that has done all of this, if that is certain. It can be undone first. null does not mean that it was the user',
    }),
  }),
  {
    because: 'changed',
    fields: ['description'],
    blockIds: [],
    excerpts: [],
    neededBy: null,
    job: null,
  },
);

const changeSchema = named(
  'ActivityChange',
  thing.extend({
    did: z.enum(['created', 'changed', 'deleted']),
    fields: z
      .array(z.object({ name: z.string(), from: z.string(), to: z.string(), isList: z.boolean() }))
      .meta({
        description:
          'What was changed, in short and with names instead of ids. When `isList`, `from` is what was taken out of the list, and `to` what was added',
      }),
    versions: z
      .object({ from: z.int().nullable(), to: z.int().nullable() })
      .nullable()
      .meta({ description: 'Of a text or drawing: its versions before and after' }),
    isUndone: z.boolean(),
    stays: orNull(staySchema),
  }),
  {
    ...exampleThing,
    did: 'changed',
    fields: [{ name: 'title', from: 'Flash sales', to: 'Flash sale', isList: false }],
    versions: null,
    isUndone: false,
    stays: null,
  } satisfies ActivityChange,
);
export const jobChangesSchema: z.ZodType<AiJobChanges> = pageOf(changeSchema).extend({
  job: jobSchema,
});

export const undoProgressSchema: z.ZodType<UndoProgress> = named(
  'UndoProgress',
  z.object({
    left: z.int().meta({
      description: 'How many things are still to come. Send the request again until it is 0',
    }),
    changed: z.int().meta({ description: 'How many records this request has changed' }),
    stays: z.array(thing.extend({ stays: staySchema })).meta({
      description: 'What this request has left as it is, and why: the first hundred',
    }),
    stayCount: z.int(),
    renamed: renamedSchema,
    job: jobSchema,
  }),
  {
    left: 0,
    changed: 14,
    stays: [],
    stayCount: 0,
    renamed: [],
    job: { ...example, state: 'undone' },
  },
);
