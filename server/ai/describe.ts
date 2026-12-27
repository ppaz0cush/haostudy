import { z } from '@hono/zod-openapi';
import type { Effect, Tool } from './tool';

/**
 * What an AI is told before it uses a tool. Nothing is final here, whatever a tool does: what was deleted is in the trash, and every change can be
 * taken back. So only what takes something away from the user is called destructive, and AIs may ask him about that first.
 */
const HINTS: Record<Effect, { readOnlyHint: boolean; destructiveHint: boolean }> = {
  reads: { readOnlyHint: true, destructiveHint: false },
  changes: { readOnlyHint: false, destructiveHint: false },
  deletes: { readOnlyHint: false, destructiveHint: true },
};

type Json = Record<string, unknown>;

/** Not needed by anybody: the server checks it, and some AIs refuse what they do not know. */
const SUPERFLUOUS = new Set(['$schema', 'pattern', 'example', 'examples']);

/** `isNames` for the names of properties, which can be anything. */
function tidy(value: unknown, isNames = false): unknown {
  if (Array.isArray(value)) return value.map((item) => tidy(item));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([name, part]) =>
      !isNames && SUPERFLUOUS.has(name) ? [] : [[name, tidy(part, name === 'properties')]],
    ),
  );
}

const schemaOf = (schema: z.ZodType, io: 'input' | 'output') =>
  tidy(z.toJSONSchema(schema, { io, unrepresentable: 'any' })) as Json & { type: 'object' };

export const describeTool = ({ name, title, description, effect, input, output }: Tool) => ({
  name,
  title,
  description,
  inputSchema: schemaOf(input, 'input'),
  ...(output && { outputSchema: schemaOf(output, 'output') }),
  annotations: { title, ...HINTS[effect], openWorldHint: false },
});
