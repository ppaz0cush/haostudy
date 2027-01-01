import type { z } from '@hono/zod-openapi';

/** What is wrong, with the place where it is. A reason of our own (`explaining`) says more than `unknown`. */
export function describeIssue(
  issue: z.core.$ZodIssue,
  before: readonly string[] = [],
  unknown = 'there is no such field',
): string {
  const at = (...more: string[]) => [...before, ...issue.path, ...more].join('.');
  if (issue.code !== 'unrecognized_keys') return `${at() || 'arguments'}: ${issue.message}`;
  const reason = issue.message.startsWith('Unrecognized') ? unknown : issue.message;
  return `${issue.keys.map((key) => at(key)).join(', ')}: ${reason}`;
}

/** What is wrong with an input. Several at once save an AI from finding them one call after the other. */
export const describeIssues = ({ issues }: z.ZodError): string =>
  issues
    .slice(0, 5)
    .map((issue) => describeIssue(issue))
    .join('; ');
