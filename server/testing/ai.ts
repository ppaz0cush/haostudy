import { env, exports } from 'cloudflare:workers';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { Permission } from '@/contract';
import { callTool } from '../ai/mcp';
import type { Content } from '../ai/tool';
import { TOOLS } from '../ai/tools';
import { createSession } from '../auth/sessions';

/** What a tool answers. Each has a form of its own, and a test knows what it asks for. */
// oxlint-disable-next-line typescript/no-explicit-any
type Answer = any;

/** An AI that uses the tools as the server does, without the way over the network. What does not work is thrown. */
export async function startAi(permission: Permission = 'read') {
  const { session } = await createSession(env.DB, 'key', 'Reader', permission);
  const call = async (name: string, input: object = {}): Promise<Content[]> => {
    const tool = TOOLS.find((one) => one.name === name)!;
    const context = { env, session, origin: 'http://localhost', space: 'main' } as const;
    const { content, isError } = await callTool(tool, context, input);
    if (isError) throw new Error((content[0] as { text: string }).text);
    return content;
  };
  return {
    call,
    ask: async (name: string, input?: object): Promise<Answer> => {
      const [first] = await call(name, input);
      return JSON.parse((first as { text: string }).text);
    },
  };
}

/** A real client of the standard, as AIs use it. */
export async function connectAi(token: string): Promise<Client> {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
      fetch: (input, init) => exports.default.fetch(new Request(input, init)),
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

/** What an AI is told before it uses anything, without the tool that is only there for trying out the app. */
export async function readToolList() {
  const { token } = await createSession(env.DB, 'key', 'Reader', 'read');
  const client = await connectAi(token);
  const { tools } = await client.listTools();
  const instructions = client.getInstructions() ?? '';
  await client.close();
  return { tools: tools.filter(({ name }) => name !== 'draw'), instructions };
}
