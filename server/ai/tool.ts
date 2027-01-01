import { z } from '@hono/zod-openapi';
import type { TableName } from '@/contract';
import { SPACES, spaceAt, type Space } from '@/domain';
import { openJob } from '../activity/jobs';
import { actorOf } from '../auth/access';
import type { Session } from '../auth/sessions';
import type { Env } from '../env';
import { checksum } from '../http/changes';
import { ApiError } from '../http/errors';
import type { Editor } from '../shared/edit';
import { inSpace, whyNever } from '../workspaces/spaces';

/** What a tool does to the data. It decides who may use it, and what an AI is told about it. */
export type Effect = 'reads' | 'changes' | 'deletes';

/** A route of the API as the OpenAPI document names it, for example "GET /concepts/{id}". */
export type Route = `${'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'} /${string}`;

export interface ToolContext {
  env: Env;
  /** Who asks. Whether it may change something was checked before. */
  session: Session;
  /** The website. An answer names an address on it with `urlOf`, because those of the workspaces differ. */
  origin: string;
  /** Which workspace it is about. `env` only knows this one. */
  space: Space;
}

/** What the protocol can send besides JSON. */
export type Content =
  { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string };

/** An answer that is more than one object: the object first, and what an AI reads better on its own. */
export class Answer {
  readonly value: object;
  readonly content: readonly Content[];
  constructor(value: object, ...content: readonly Content[]) {
    this.value = value;
    this.content = content;
  }
}

interface Definition<S extends z.ZodObject, C extends ToolContext, E extends Effect> {
  name: string;
  /** For people: AIs show it when they ask whether they may use the tool. */
  title: string;
  /** All that an AI knows about it, so write it for somebody who has never seen the app. */
  description: string;
  effect: E;
  /** Flat, and without references and choices between objects, because not every AI understands those. */
  input: S;
  /**
   * Set it when the standard asks for a certain form of the answer. The object is then sent in a machine-readable way as well. It has to be loose: an AI
   * that has read this once would refuse an answer with something new in it.
   */
  output?: z.ZodObject;
  /** Is said together with what is wrong with an input. For what an AI could not guess, such as why it cannot do something here. */
  ifWrong?: string;
  /** The others have nothing like it, or it is the same in all workspaces. All other tools can be used for each of them. */
  isOnlyForMain?: true;
  /** What it is all about, if not every workspace has that. Where there is none, an AI hears why instead of "not found". */
  about?: TableName;
  /** What an AI can do with it instead of using the API. A test names the routes that no tool has. */
  covers: readonly Route[];
  run: (context: C, input: z.output<S>) => Promise<object>;
}

export type Tool = Definition<z.ZodObject, ToolContext, Effect>;

const workspace = z.enum(SPACES).optional().meta({
  description:
    'Only when the user speaks of another one than the main one, and then with every call. "draft": Draft, for ideas in life, such as finances. "wiki": the Wiki, texts about system design; a wiki is a concept there, and a tag is a topic. "tech" and "life": Tech and Life, which are to take the place of all others',
});

/** What a tool calls the thing that it is about, which can be an address. */
const ADDRESSES = ['id', 'of'];
/** The workspace that an address among them leads to. One without a workspace in it says nothing about that. */
const spaceOfAddress = (given: Record<string, unknown>): Space | undefined =>
  ADDRESSES.flatMap((name) => {
    const address = given[name];
    if (typeof address !== 'string' || !address.includes('/')) return [];
    return spaceAt(URL.parse(address.trim(), 'http://localhost')?.pathname ?? '');
  }).find((space) => space !== 'main');

/** Where else something can be, because nobody would guess it. */
const ELSEWHERE: Readonly<Record<Space, string>> = {
  main: 'If it is in Draft or in the Wiki, send `workspace`: "draft" or "wiki", and for Tech or Life "tech" or "life"',
  draft:
    'This was about Draft. For the main workspace, leave `workspace` out, and for the Wiki send "wiki"',
  wiki: 'This was about the Wiki. For the main workspace, leave `workspace` out, and for Draft send "draft"',
  tech: 'This was about Tech. For Life send "life", and for the main workspace, leave `workspace` out',
  life: 'This was about Life. For Tech send "tech", and for the main workspace, leave `workspace` out',
};
const explain = (error: unknown, space: Space): unknown =>
  error instanceof ApiError && error.code === 'not_found'
    ? new ApiError('not_found', `${error.message}. ${ELSEWHERE[space]}`)
    : error;

/** One tool for all workspaces. It knows nothing of that: it gets a database that has only one of them. */
export const forEachWorkspace = (tool: Tool): Tool => ({
  ...tool,
  input: tool.input.extend({ workspace }),
  async run(context, { workspace: chosen, ...given }) {
    const space = spaceOfAddress(given) ?? (chosen as Space | undefined) ?? 'main';
    const why = tool.about && whyNever(space, tool.about);
    if (why) throw new ApiError('bad_request', `Nothing was done. ${why}`);
    try {
      if (space === 'main') return await tool.run(context, given);
      const answer = await tool.run({ ...context, space, env: inSpace(context.env, space) }, given);
      const { value, content } = answer instanceof Answer ? answer : new Answer(answer);
      return new Answer({ workspace: space, ...value }, ...content);
    } catch (error) {
      throw explain(error, space);
    }
  },
});

/** A tool that only reads. The compiler knows the input inside of the definition, and nobody has to know it outside. */
export const defineTool = <S extends z.ZodObject>(
  definition: Definition<S, ToolContext, 'reads'>,
): Tool => (definition.isOnlyForMain ? definition : forEachWorkspace(definition));

interface ChangeContext extends ToolContext {
  /** Everything has to be saved with it (`edit`), so that the user can take back the whole job. */
  editor: Editor;
}

const job = z.string().trim().min(3).max(200).meta({
  description:
    'What the user has asked for, in a few words of his language, such as "Graph about Kafka". He can undo all of it at once, so use exactly the same words in every call for one request, or the `job` from an answer',
});

/** A tool that changes something. It needs not care about the job: that is an input of all of them, and part of every answer. */
export const defineChange = <S extends z.ZodObject>({
  input,
  run,
  ...rest
}: Definition<S, ChangeContext, 'changes' | 'deletes'>): Tool => {
  const tool: Tool = {
    ...rest,
    input: input.extend({ job }),
    async run(context, { job: name, ...given }) {
      const { env, session, space } = context;
      const opened = await openJob(env.DB, session, name as string);
      const editor: Editor = {
        db: env.DB,
        actor: actorOf(session),
        job: opened,
        expected: null,
        // Its answer can get lost, and the AI sends it again. So everything has to be saved with one `edit`.
        repeatable: {
          sessionId: session.id,
          key: await checksum(`${space} ${rest.name} ${JSON.stringify(given)}`),
          request: null,
          job: opened.id,
        },
      };
      // It was checked against the whole input, of which this is the part without the job.
      const answer = await run({ ...context, editor }, given as z.output<S>);
      // An answer that is repeated names the job that has done it.
      return { job: opened.id, ...answer };
    },
  };
  return rest.isOnlyForMain ? tool : forEachWorkspace(tool);
};
