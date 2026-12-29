import { z } from '@hono/zod-openapi';
import { openJob } from '../activity/jobs';
import { actorOf } from '../auth/access';
import type { Session } from '../auth/sessions';
import type { Env } from '../env';
import { checksum } from '../http/changes';
import type { Editor } from '../shared/edit';

/** What a tool does to the data. It decides who may use it, and what an AI is told about it. */
export type Effect = 'reads' | 'changes' | 'deletes';

/** A route of the API as the OpenAPI document names it, for example "GET /concepts/{id}". */
export type Route = `${'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'} /${string}`;

export interface ToolContext {
  env: Env;
  /** Who asks. Whether it may change something was checked before. */
  session: Session;
  /** Where the app is, for addresses that the user can open. */
  origin: string;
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
  /** What an AI can do with it instead of using the API. A test names the routes that no tool has. */
  covers: readonly Route[];
  run: (context: C, input: z.output<S>) => Promise<object>;
}

export type Tool = Definition<z.ZodObject, ToolContext, Effect>;

/** A tool that only reads. The compiler knows the input inside of the definition, and nobody has to know it outside. */
export const defineTool = <S extends z.ZodObject>(
  definition: Definition<S, ToolContext, 'reads'>,
): Tool => definition;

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
}: Definition<S, ChangeContext, 'changes' | 'deletes'>): Tool => ({
  ...rest,
  input: input.extend({ job }),
  async run(context, { job: name, ...given }) {
    const { env, session } = context;
    const opened = await openJob(env.DB, session, name as string);
    const editor: Editor = {
      db: env.DB,
      actor: actorOf(session),
      job: opened,
      expected: null,
      // Its answer can get lost, and the AI sends it again. So everything has to be saved with one `edit`.
      repeatable: {
        sessionId: session.id,
        key: await checksum(`${rest.name} ${JSON.stringify(given)}`),
        request: null,
        job: opened.id,
      },
    };
    // It was checked against the whole input, of which this is the part without the job.
    const answer = await run({ ...context, editor }, given as z.output<S>);
    // An answer that is repeated names the job that has done it.
    return { job: opened.id, ...answer };
  },
});
