import { z } from '@hono/zod-openapi';

/** JSON inside of a text, for what has no other place in an address. */
export const jsonText = z.string().transform((text, context): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    context.addIssue({ code: 'custom', message: 'has to be JSON' });
    return z.NEVER;
  }
});
