import { env } from 'cloudflare:workers';
import { z } from '@hono/zod-openapi';
import { expect, it } from 'vitest';
import { createSession } from '../auth/sessions';
import { describeTool } from './describe';
import { defineChange, type Answer } from './tool';

it('whatever changes something belongs to a job, without that the tool has to think of it', async () => {
  const { session } = await createSession(env.DB, 'key', 'ChatGPT');
  const rename = defineChange({
    name: 'rename',
    title: 'Rename',
    description: 'Renames something',
    effect: 'changes',
    input: z.strictObject({ name: z.string() }),
    covers: [],
    run: ({ editor }, input) =>
      Promise.resolve({ input, actor: editor.actor, title: editor.job?.title }),
  });
  expect(describeTool(rename)).toMatchObject({
    inputSchema: { required: ['name', 'job'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
  });
  const context = { env, session, origin: 'http://localhost', space: 'tech' } as const;
  const input = { name: 'Kafka', job: 'Rename a topic' };
  const { value } = (await rename.run(context, input)) as Answer;
  expect(value).toEqual({
    workspace: 'tech',
    input: { name: 'Kafka' },
    actor: 'key: ChatGPT',
    title: 'Rename a topic',
    job: expect.stringMatching(/^job_/),
  });
});
