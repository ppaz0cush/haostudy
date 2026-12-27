import type { z } from '@hono/zod-openapi';

const describeIssue = (issue: z.core.$ZodIssue): string =>
  issue.code === 'unrecognized_keys'
    ? `${issue.keys.map((key) => [...issue.path, key].join('.')).join(', ')}: there is no such field`
    : `${issue.path.join('.') || 'arguments'}: ${issue.message}`;

/** What is wrong with an input. Several at once save an AI from finding them one call after the other. */
export const describeIssues = ({ issues }: z.ZodError): string =>
  issues.slice(0, 5).map(describeIssue).join('; ');
