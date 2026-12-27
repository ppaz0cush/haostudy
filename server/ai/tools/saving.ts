import { z } from '@hono/zod-openapi';
import type { TableName } from '@/contract';
import type { Id } from '@/domain';
import { newTextSchema, type NewText } from '../../documents/schema';
import { ApiError } from '../../http/errors';
import { ofRecord, type RecordStep, type Step } from '../../shared/steps';

export const MOST_AT_ONCE = 50;
/** The free plan of Cloudflare allows 10 ms of computing for a call: see docs/testing.md. */
export const MOST_CHARACTERS = 30_000;

export function requireShortEnough(texts: readonly (string | undefined)[]): void {
  const characters = texts.reduce((sum, text = '') => sum + text.length, 0);
  if (characters <= MOST_CHARACTERS) return;
  throw new ApiError(
    'bad_request',
    `All texts together have ${characters} characters, and ${MOST_CHARACTERS} is the most in one call. Send the rest in further calls. A single text that is longer can be continued with edit_text and "add_at_end"`,
  );
}

/** An AI sends the same tool for what is new and for what it changes, so that there are fewer to choose from. */
export const which = {
  id: z.string().optional().meta({ description: 'Of the one to change. None: it is a new one' }),
  version: z.string().optional().meta({
    description:
      'Together with the id: the `version` that fetch has said. If it was changed since then, nothing is saved',
  }),
};

const { markdown } = newTextSchema.shape;

/** A text that something new comes with. The one of something that exists is protected by the rules of edit_text. */
export const firstText = (what: string) =>
  markdown.meta({
    description: `${what}, as Markdown, with code, commands and names from code in backticks. It can have headings, nested lists, tasks, tables, quotes, code blocks, links and boxes for hints ("> [!NOTE]"), but no HTML; \`markdown\` of edit_text says all that is possible. Only for a new one: for one that exists, use edit_text`,
  });

/** Nothing is no text, and not an empty one. */
export const textFrom = (written: string | undefined): NewText | undefined =>
  written?.trim() ? { markdown: written } : undefined;

interface Fields<S extends z.ZodType, T> {
  /** What the API accepts for it. */
  fields: S;
  step: T;
}

/** What can be sent and what is needed depends on whether there is an id. */
export function saveOne<K extends TableName, N extends z.ZodType, C extends z.ZodType, T>(
  { id, version, ...given }: { id?: string | undefined; version?: string | undefined },
  creation: Fields<N, (draft: z.output<N>) => Step<T>>,
  change: Fields<C, (id: Id, change: z.output<C>) => RecordStep<K, T>>,
): Step<T> {
  return id === undefined
    ? creation.step(accept(creation.fields, given, 'only for one that exists, with its id'))
    : ofRecord(change.step(id, accept(change.fields, given, 'only for a new one')), version);
}

function accept<S extends z.ZodType>(schema: S, given: object, wrongPlace: string): z.output<S> {
  const { success, data, error } = schema.safeParse(given);
  if (success) return data;
  const [issue] = error.issues;
  throw new ApiError(
    'bad_request',
    issue?.code === 'unrecognized_keys'
      ? `body.${issue.keys.join(', ')}: ${wrongPlace}`
      : `body.${issue?.path.join('.')}: ${issue?.message}`,
  );
}
