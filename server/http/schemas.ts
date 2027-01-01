import { z } from '@hono/zod-openapi';

/** A schema that the OpenAPI document refers to by name, with an example that the compiler checks. */
export const named = <T extends z.ZodType>(name: string, schema: T, example: z.input<T>): T =>
  schema.openapi(name, { example });

/** For what somebody could send although it is not possible: the reason instead of "there is no such field". Goes into `z.strictObject`. */
export const explaining = (reasons: Readonly<Record<string, string>>) => ({
  error: (issue: z.core.$ZodRawIssue): string | undefined => {
    if (issue.code !== 'unrecognized_keys') return undefined;
    const known = issue.keys.flatMap((key) => (Object.hasOwn(reasons, key) ? reasons[key]! : []));
    return known.length > 0 ? known.join('. ') : undefined;
  },
});

/** Ids of other records. The database keeps each of them only once. */
export const idList = z
  .array(z.string())
  .refine((ids) => new Set(ids).size === ids.length, 'has the same id twice')
  .openapi({ uniqueItems: true });

/** Lists in addresses are separated by commas. */
const separated = <T extends z.ZodType<unknown, string>>(item: T, description: string) =>
  z
    .string()
    .transform((text) => text.split(',').map((part) => part.trim()))
    .pipe(z.array(item).min(1))
    .optional()
    .openapi({ description });

export const listOf = <T extends z.ZodType<unknown, string>>(item: T, description: string) =>
  separated(item, `${description}. Several are separated by commas and mean "any of these"`);

/** Lets the caller leave out what is not needed. By default there is everything, so nobody has to ask twice. */
export const includeQuery = <T extends string>(parts: readonly [T, ...T[]]) => ({
  include: separated(
    z.enum(parts),
    `What to return in addition, separated by commas: ${parts.join(', ')}. All of it if you leave this out`,
  ).default([...parts]),
});

export const pageQuery = {
  limit: z.coerce.number().int().min(1).max(200).default(50).meta({
    description: 'How many to return at most',
  }),
  offset: z.coerce.number().int().min(0).default(0).meta({
    description: 'How many to skip, see `next` in the answer',
  }),
};

/** One page of a list. */
export const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    total: z.int().meta({ description: 'How many there are on all pages' }),
    next: z.int().nullable().meta({
      description: 'The `offset` of the next page; null on the last one',
    }),
  });

const isIncomplete = z.literal(true).openapi('Incomplete', {
  description:
    'Something can be missing, because many texts have changed. Ask the same again, at once, until this is gone',
});

/** One page of what was found by words. */
export const foundPageOf = <T extends z.ZodType>(item: T) =>
  pageOf(item).extend({ isIncomplete: isIncomplete.optional() });

export const versionField = z.string().meta({
  description:
    'Changes with every change. Send it as If-Match to make sure that you change what you have read',
  example: '412-3f9a1c07',
});

export const dates = {
  createdAt: z.iso.datetime().meta({ example: '2026-12-01T09:30:00.000Z' }),
  updatedAt: z.iso.datetime().meta({
    description: 'When the content was edited last',
    example: '2026-12-20T17:05:12.000Z',
  }),
};

export const idParam = (name: string, example: string) =>
  z.object({ id: z.string().meta({ description: `The id of the ${name}`, example }) });
