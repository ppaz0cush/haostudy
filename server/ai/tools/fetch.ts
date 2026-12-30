import { z } from '@hono/zod-openapi';
import { blocksToMarkdown, type DocBlock, type Id } from '@/domain';
import { blocksById } from '../../documents/blocks';
import { ApiError } from '../../http/errors';
import { NAMES } from '../../shared/references';
import { urlOf } from '../addresses';
import { readAddress } from '../pages';
import { fitting, MAX_ANSWER, partOf, sizeOf, withShortTexts } from '../size';
import { readThing } from '../things';
import { documentOf, type Thing } from '../things/thing';
import { defineTool } from '../tool';

/** For each list that belongs to something. What does not fit is a call away. */
const ROOM_FOR_LIST = 4_000;
/** For what is said about a text that continues. */
const ROOM_FOR_HINT = 300;

function describe({ fields, lists = {} }: Thing) {
  const shown: Record<string, unknown> = {};
  const more: Record<string, string> = {};
  // The items of list_records have the same fields, completely.
  const inFields = Object.entries(fields).flatMap(([name, items]) =>
    Array.isArray(items) ? [[name, { items, rest: 'list_records' }] as const] : [],
  );
  const all: Thing['lists'] = { ...Object.fromEntries(inFields), ...lists };
  for (const [name, { items, total = items.length, rest }] of Object.entries(all)) {
    const kept = fitting(withShortTexts(items), ROOM_FOR_LIST);
    shown[name] = kept;
    if (kept.length < total) more[name] = `${kept.length} of ${total}. For all of them use ${rest}`;
  }
  return {
    ...withShortTexts(fields),
    ...shown,
    ...(Object.keys(more).length > 0 && { more }),
  };
}

/** The passage that an address leads to. It may be gone since the user has copied it. */
async function passageOf(db: D1Database, id: Id, blockId: Id) {
  const document = await documentOf(db, id, 'blocks');
  const blocks = (document?.blocks ?? []) as DocBlock[];
  const block = blocksById(blocks).get(blockId);
  return block
    ? { id: blockId, markdown: partOf(blocksToMarkdown([block]), ROOM_FOR_LIST).part }
    : { id: blockId, isGone: true };
}

export const fetchTool = defineTool({
  name: 'fetch',
  title: 'Read',
  description: `Reads one thing completely: a concept, question, board, topic, subpage, saved view, connection, template, attempt, drawing or file. \`id\` is an id from another answer, or an address of the app that the user has copied (also one with a passage behind "#", or of a page such as /revision).

\`text\` is what the user has written about it, as Markdown; for a board or topic it is what is on it, in words, and for a drawing its shapes, words and arrows, each with its place and what it is connected with. \`metadata\` has its fields, the \`version\` that a change needs (\`textVersion\` is for edit_text), and everything that belongs to it, with ids that you can fetch: the connections of a concept as sentences, its boards, topics and questions. Which texts mention it is not among them, because that needs a look through all texts: list_records with \`kind\` mentions and \`of\`.

In a text, \`attachment:<id>\` is an image or file (see get_file), \`drawing:<id>\` a drawing (fetch it to know what is in it). A long text comes in parts: then its last line says how to get the next one. To see a list of things, use list_records; for what is around a concept over several steps, get_graph.`,
  effect: 'reads',
  input: z.strictObject({
    id: z.string().trim().min(1).max(2_000).meta({
      description:
        'For example "cpt_01", "/concepts/cpt_01" or the complete address of a page of HaoStudy',
    }),
    from: z.int().min(0).optional().meta({
      description: 'Where to go on in a long text. The end of the part before says it',
    }),
  }),
  output: z.looseObject({
    id: z.string(),
    title: z.string(),
    text: z.string(),
    url: z.string(),
    metadata: z.looseObject({ type: z.string() }),
  }),
  covers: [
    'GET /concepts/{id}',
    'GET /questions/{id}',
    'GET /boards/{id}',
    'GET /topics/{id}',
    'GET /subpages/{id}',
    'GET /views/{id}',
    'GET /templates/{id}',
    'GET /connections/{id}',
    'GET /connection-kinds/{id}',
    'GET /drawings/{id}',
    'GET /drawings/{id}/content',
    'GET /drawings/{id}/elements',
  ],
  async run({ env, origin, space }, { id: given, from = 0 }) {
    const address = readAddress(given, origin);
    if (!address) {
      throw new ApiError(
        'bad_request',
        `"${partOf(given, 200).part}" leads to nothing in HaoStudy. search finds things by their words`,
      );
    }
    const { page, blockId } = address;
    if (!address.id) {
      const { title, shows, path } = page!;
      return {
        id: path,
        title,
        text: shows,
        url: urlOf({ origin, space }, path),
        metadata: { type: 'page' },
      };
    }
    const { id, table, thing } = await readThing(env, address.id);
    const block = blockId ? await passageOf(env.DB, id, blockId) : null;
    const answer = {
      id,
      title: partOf(thing.title, 1_000).part,
      text: '',
      url: urlOf({ origin, space }, thing.path),
      metadata: {
        type: NAMES[table],
        // What was said once does not have to be said with every part.
        ...(from === 0 && describe(thing)),
        ...(page && { page: { title: page.title, shows: page.shows } }),
        ...(block && { passage: block }),
      },
    };
    const text = thing.text.trim() ? thing.text : 'The user has not written anything here yet.';
    const { part, next } = partOf(text, MAX_ANSWER - sizeOf(answer) - ROOM_FOR_HINT, from);
    if (next === null) return { ...answer, text: part };
    return {
      ...answer,
      text: `${part}\n\n[The text goes on. Call fetch with the same id and \`from\` ${next} for the next part. It has ${text.length} characters.]`,
      metadata: { ...answer.metadata, next },
    };
  },
});
