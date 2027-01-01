import { z } from '@hono/zod-openapi';
import type { TableName } from '@/contract';
import type { Id } from '@/domain';
import { linksToOutside } from '../../documents/outside';
import { newTextSchema, type NewText } from '../../documents/schema';
import { toBlocks } from '../../documents/text';
import { ApiError } from '../../http/errors';
import { repeatedTopics } from '../../shared/names';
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
      'Together with the id: the `version` from fetch, list_records or the last answer. Send it whenever you have it: if the user has changed something since then, nothing is saved. A list needs it',
  }),
};

/** Which of the two would count, nobody could tell. */
export function requireOnce(place: string, given: readonly { id?: string | undefined }[]): void {
  const ids = given.map(({ id }) => id);
  const again = ids.findIndex((id, index) => id !== undefined && ids.indexOf(id) < index);
  if (again === -1) return;
  throw new ApiError(
    'bad_request',
    `${place}.${again}.id: "${ids[again]}" is there twice. Send everything about it in one`,
  );
}

const { markdown } = newTextSchema.shape;

/** A text that something new comes with. The one of something that exists is protected by the rules of edit_text. */
export const firstText = (what: string) =>
  markdown.meta({
    description: `${what}, as Markdown, with code, commands and names from code in backticks. It can have headings, nested lists, tasks, tables, quotes, code blocks, links, boxes for hints ("> [!NOTE]") and notes ({==words==}{>>note<<}), but no HTML. An image has to be stored first (upload_file). \`markdown\` of edit_text says all that is possible. Only for a new one: for one that exists, use edit_text`,
  });

/** What an AI has to know although everything was saved. */
export const withNotes = <T extends object>(answer: T, notes: readonly string[]) =>
  notes.length > 0 ? { ...answer, notes } : answer;

export const aboutLinks = (linked: readonly string[], place?: string): string[] =>
  linked.map(
    (url) =>
      `${place ? `${place}: ` : ''}${url} is a link in the text and is not shown there, because the app would ask that website each time that the user opens the text. To show an image, store it with upload_file and put the \`markdown\` of its answer into the text`,
  );

export const aboutTopics = (...found: Parameters<typeof repeatedTopics>): string[] =>
  repeatedTopics(...found).map(
    ({ name, ids }) =>
      `There are ${ids.length} with the name "${name}" now: ${ids.join(', ')}. Tell the user, who may want only one of them, and delete none without being asked`,
  );

/** Nothing is no text, and not an empty one. */
export function textFrom(
  written: string | undefined,
  place: string,
  notes: string[],
): NewText | undefined {
  if (!written?.trim()) return undefined;
  // Reading it twice takes time, and only an image can be from elsewhere.
  if (!written.includes('![')) return { markdown: written };
  const { blocks, linked } = linksToOutside(toBlocks({ markdown: written }));
  notes.push(...aboutLinks(linked, place));
  return { blocks: [...blocks] };
}

interface Fields<S extends z.ZodType, T> {
  /** What the API accepts for it. */
  fields: S;
  step: T;
}

/** What can be sent and what is needed depends on whether there is an id. */
export function saveOne<
  K extends TableName,
  N extends z.ZodType,
  C extends z.ZodType,
  T extends { version: string },
>(
  { id, version, ...given }: { id?: string | undefined; version?: string | undefined },
  creation: Fields<N, (draft: z.output<N>) => Step<T>>,
  change: Fields<C, (id: Id, change: z.output<C>) => RecordStep<K, T>>,
): Step<Omit<T, 'version'> & { version: string | undefined }> {
  if (id === undefined) {
    return creation.step(accept(creation.fields, given, 'only for one that exists, with its id'));
  }
  return changeOne({ id, version, ...given }, change);
}

/** The same for what an AI cannot create. */
function changeOne<K extends TableName, C extends z.ZodType, T extends { version: string }>(
  { id, version, ...given }: { id: string; version?: string | undefined },
  { fields, step }: Fields<C, (id: Id, change: z.output<C>) => RecordStep<K, T>>,
): Step<Omit<T, 'version'> & { version: string | undefined }> {
  const accepted = accept(fields, given, 'only for a new one');
  if (version === undefined) requireNothingReplaced(given);
  const { load, change: save } = ofRecord(step(id, accepted), version);
  return {
    load,
    // Who has not said what he has seen gets no version, which would allow him to replace what he has not seen either.
    change: (copy) => ({ ...save(copy), ...(version === undefined && { version: undefined }) }),
  };
}

/** What he writes down for himself, in as many lines as he likes. An AI has to know what stands there to keep it. */
const HIS_WORDS: ReadonlySet<string> = new Set(['note', 'missed']);
/** Lists in which each item says itself what it changes, so nothing is lost that is not in them. */
const ADDED: ReadonlySet<string> = new Set(['choices']);
/** A list that is sent as JSON. */
const IS_LIST: ReadonlySet<string> = new Set(['advanced']);

/** The user may have added a topic since the AI has read it. A new name or priority replaces nothing that he would miss. */
function requireNothingReplaced(given: object): void {
  const replaced = Object.entries(given).flatMap(([name, value]) =>
    (Array.isArray(value) && !ADDED.has(name)) || IS_LIST.has(name) || HIS_WORDS.has(name)
      ? [name]
      : [],
  );
  if (replaced.length === 0) return;
  throw new ApiError(
    'version_required',
    `${replaced.join(', ')} can overwrite what the user has changed since, so send the \`version\` along that you have read. fetch and list_records say it: look at what is there now, keep it, and add yours`,
  );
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
