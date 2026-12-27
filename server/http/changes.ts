import { z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { openJob } from '../activity/jobs';
import { actorOf } from '../auth/access';
import type { Editor } from '../shared/edit';
import type { AppEnv } from './router';

const job = {
  'X-HaoStudy-Job': z.string().min(3).max(1_000).optional().meta({
    description:
      'What the user has asked you for, in a few words, percent-encoded (encodeURIComponent). Send the same words with everything that you change for it: the user sees it together, and can take back all of it at once. Without it, everything belongs together that you change without a pause of two hours',
    example: 'Summarize%20my%20notes%20about%20Kafka',
  }),
};

const repeating = {
  'Idempotency-Key': z.string().min(8).max(200).optional().meta({
    description:
      'Makes it safe to repeat a request whose answer got lost: within a day, the same request with the same key is carried out once and gets the same answer. Choose a new one for every change, for example a UUID',
    example: '7c0e5c1e-4c1b-4d0e-9a55-0d8f2f1f6b1a',
  }),
};

/** The headers of a request that creates something. */
export const creationHeaders = z.object({ ...repeating, ...job });

/** The headers of a request that changes or deletes something. */
export const changeHeaders = z.object({
  'If-Match': z.string().optional().meta({
    description:
      'The `version` that you have read (also the header ETag of the answer). If it was changed since then, nothing happens and you get "changed_meanwhile"',
    example: '"412-3f9a1c07"',
  }),
  ...repeating,
  ...job,
});

/** The header of a request that changes something of which there are no versions. */
export const jobHeaders = z.object(job);

/** "*" stands for any version, and quotes and the prefix W/ are only decoration. */
function versionsIn(header: string | undefined): string[] | null {
  if (!header || header.trim() === '*') return null;
  return header.split(',').map((version) =>
    version
      .trim()
      .replace(/^W\//, '')
      .replace(/^"(.*)"$/, '$1'),
  );
}

/** A sentence in a header. Programs that do not encode it have said it as well as they could. */
function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export async function checksum(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Who makes the change that this request asks for. `content` is what was sent. */
export async function editorOf(context: Context<AppEnv>, content?: unknown): Promise<Editor> {
  const session = context.get('session');
  const key = context.req.header('Idempotency-Key');
  const title = decode(context.req.header('X-HaoStudy-Job') ?? '');
  const { method, url } = context.req;
  const asked = () => `${method} ${url} ${JSON.stringify(content)}`;
  return {
    db: context.env.DB,
    actor: actorOf(session),
    job: session.kind === 'browser' ? null : await openJob(context.env.DB, session, title),
    expected: versionsIn(context.req.header('If-Match')),
    repeatable: key ? { sessionId: session.id, key, request: await checksum(asked()) } : null,
  };
}

/** Sends a record with its version in the header, where programs for HTTP look for it. */
export function withVersion<T extends { version: string }>(context: Context, record: T): T {
  context.header('ETag', `"${record.version}"`);
  return record;
}
