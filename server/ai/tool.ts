import type { z } from '@hono/zod-openapi';
import type { Session } from '../auth/sessions';
import type { Env } from '../env';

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

interface Definition<S extends z.ZodObject> {
  name: string;
  /** For people: AIs show it when they ask whether they may use the tool. */
  title: string;
  /** All that an AI knows about it, so write it for somebody who has never seen the app. */
  description: string;
  effect: Effect;
  /** Flat, and without references and choices between objects, because not every AI understands those. */
  input: S;
  /** Set it when the standard asks for a certain form of the answer. The object is then sent in a machine-readable way as well. */
  output?: z.ZodObject;
  /** What an AI can do with it instead of using the API. A test names the routes that no tool has. */
  covers: readonly Route[];
  run: (context: ToolContext, input: z.output<S>) => Promise<object>;
}

export type Tool = Definition<z.ZodObject>;

/** The compiler knows the input inside of the definition, and nobody has to know it outside. */
export const defineTool = <S extends z.ZodObject>(definition: Definition<S>): Tool => definition;
