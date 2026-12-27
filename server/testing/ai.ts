import { env, exports } from 'cloudflare:workers';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { Permission } from '@/contract';
import { createSession } from '../auth/sessions';

/** An AI with the official client. It gets an answer as an object, or the words of an error. */
export async function startAi(permission: Permission = 'write', name = 'Claude') {
  const { token, session } = await createSession(env.DB, 'key', name, permission);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
      fetch: (input, init) => exports.default.fetch(new Request(input, init)),
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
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
export type Ai = Awaited<ReturnType<typeof startAi>>;
