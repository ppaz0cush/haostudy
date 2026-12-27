import { z } from '@hono/zod-openapi';
import {
  createId,
  findDatesProblem,
  LINK_MATCHES,
  PRIORITIES,
  setConceptsArchived,
  setDates,
  setQuestionsArchived,
  STATUSES,
  type DatedCollection,
  type ExternalReference,
  type Id,
  type Timestamps,
} from '@/domain';
import { ApiError } from '../http/errors';
import { idList, listOf } from '../http/schemas';
import { isOneOf, type Condition } from './selection';
import type { WorkingCopy } from './working-copy';

/** Concepts, questions and boards share these fields, so they mean the same everywhere. */

export const topicIdsField = idList.meta({
  description:
    'The topics it belongs to. The first one gives it its color. The list is replaced as a whole, so send all of them',
});
export const subpageIdsField = idList.meta({
  description:
    'The subpages that it is on. The user puts things there by hand, so ask before you change it. The list is replaced as a whole',
});
export const statusField = z.enum(STATUSES).meta({
  description:
    'How far the user is with it: new (only noted), editing (being written), learning, solid (known). The user sets it by hand; nothing changes it automatically',
});
export const priorityField = z
  .enum(PRIORITIES)
  .meta({ description: 'How important it is to the user' });
export const archivedAtField = z.iso.datetime().nullable().meta({
  description:
    'Null, or since when it is archived. Something archived is kept with all its connections, but the app leaves it out of tables, search, exploration and practice',
});

export const subpageFilter = z.string().min(1).optional().meta({
  description: 'Only what was put on this subpage, without what is on those in it',
});

/** Fields that only make sense when something is changed. */
export const changeOfState = {
  archived: z.boolean().optional().meta({
    description: 'true archives it, false brings it back. Prefer this to deleting',
  }),
};
const givenDate = z.iso.datetime({ offset: true }).optional();
export const changeOfDates = {
  createdAt: givenDate.meta({
    description:
      'Only to correct when it was really created, for example for older notes. Not in the future',
  }),
  updatedAt: givenDate.meta({
    description: 'Only to correct when it was edited last. Every other change sets it to now',
  }),
};

export const archivedFilter = z.enum(['no', 'yes', 'any']).default('no').meta({
  description: 'no: only what is in use. yes: only what is archived. any: both',
});
export const topicFilter = listOf(z.string(), 'Ids of topics');
export const linkMatch = (list: string) =>
  z
    .enum(LINK_MATCHES)
    .default('any')
    .meta({
      description: `any: has at least one of ${list}. none: has none of them. empty: has none at all. filled: has at least one, whichever`,
    });
export const statusFilter = listOf(z.enum(STATUSES), 'How far the user is with it');
export const priorityFilter = listOf(z.enum(PRIORITIES), 'How important it is');

export const hasState = (archived: z.output<typeof archivedFilter>): Condition[] =>
  archived === 'any'
    ? []
    : [{ sql: `t.archived_at IS ${archived === 'yes' ? 'NOT ' : ''}NULL`, values: [] }];

export const hasOneOf = (
  column: string,
  values: readonly (string | number)[] | undefined,
): Condition[] => (values ? [isOneOf(column, values)] : []);

/** The order of a list. Priorities and the like have no order in the alphabet. */
export const ORDERS = {
  title: 't.title COLLATE NOCASE, t.id',
  modified: 't.updated_at DESC, t.id',
  created: 't.created_at DESC, t.id',
} as const;

export function changeArchived(
  copy: WorkingCopy,
  table: 'concepts' | 'questions',
  id: Id,
  archived: boolean | undefined,
): void {
  const isArchived = Boolean(copy.get(table, id)?.archivedAt);
  if (archived === undefined || archived === isArchived) return;
  const setArchived = table === 'concepts' ? setConceptsArchived : setQuestionsArchived;
  setArchived(copy, [id], archived);
}

const PROBLEMS = {
  invalid: 'has to be a date such as "2026-12-20T17:05:12.000Z"',
  future: 'must not be in the future',
  reversed: 'has to be such that it was created before it was edited',
};

/** Has to come last, because every other change sets the date of the last edit. */
export function changeDates(
  copy: WorkingCopy,
  collection: DatedCollection,
  id: Id,
  { createdAt, updatedAt }: Partial<Timestamps>,
): void {
  const current = copy.get(collection, id);
  const patch = {
    ...(createdAt && { createdAt: new Date(createdAt).toISOString() }),
    ...(updatedAt && { updatedAt: new Date(updatedAt).toISOString() }),
  };
  const isSame = Object.entries(patch).every(
    ([field, date]) => current?.[field as keyof Timestamps] === date,
  );
  if (!current || isSame) return;
  const problem = findDatesProblem(current, patch);
  if (problem) {
    const field = createdAt ? 'createdAt' : 'updatedAt';
    throw new ApiError('bad_request', `body.${field}: ${PROBLEMS[problem]}`);
  }
  setDates(copy, collection, id, patch);
}

export const referenceSchema = z.object({ id: z.string(), title: z.string(), url: z.string() });
export const sentReferenceSchema = z.strictObject({
  id: z.string().optional().meta({ description: 'Leave it out for a new one' }),
  title: z.string().trim().min(1),
  url: z.url({ protocol: /^https?$/, error: 'has to be an address that begins with http(s)://' }),
});

/** A reference that was there before keeps its id, also when the caller did not send it. */
export const acceptReferences = (
  sent: readonly z.output<typeof sentReferenceSchema>[] | undefined,
  before: readonly ExternalReference[] = [],
): ExternalReference[] | undefined =>
  sent?.map(({ id, title, url }) => ({
    id:
      id ??
      before.find((reference) => reference.title === title && reference.url === url)?.id ??
      createId('ref'),
    title,
    url,
  }));
