import { env } from 'cloudflare:workers';
import type { Permission } from '@/contract';
import { createSession } from '../auth/sessions';
import { connectAi } from './ai';

/** An AI that changes something, over the network. It gets an answer as an object, or the words of an error. */
export async function startWriter(permission: Permission = 'write', name = 'Claude') {
  const { token, session } = await createSession(env.DB, 'key', name, permission);
  const client = await connectAi(token);
  const use = async <T extends object>(
    tool: string,
    input: object,
  ): Promise<T & { job: string; error?: string; repeated?: string }> => {
    const { content, isError } = await client.callTool({
      name: tool,
      arguments: { job: 'Test', ...input },
    });
    const [first] = content;
    const text = first?.type === 'text' ? first.text : '';
    return JSON.parse(isError ? JSON.stringify({ error: text }) : text);
  };
  /** In how many steps it has saved something so far. */
  const steps = () =>
    env.DB.prepare('SELECT count(DISTINCT revision) AS steps FROM changes WHERE actor = ?1')
      .bind(`key: ${name}`)
      .first<number>('steps');
  return { client, session, use, steps };
}
export type Writer = Awaited<ReturnType<typeof startWriter>>;
