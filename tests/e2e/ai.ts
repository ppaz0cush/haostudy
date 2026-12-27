import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { Locator, Page } from '@playwright/test';
import type { TestServer } from './server.ts';

/** A real client that may write, as AIs use it. */
export async function connectAi(server: TestServer, name: string) {
  const client = new Client({ name: 'test', version: '1' });
  const headers = { Authorization: `Bearer ${await server.createKey('write', name)}` };
  await client.connect(
    new StreamableHTTPClientTransport(new URL('/mcp', server.url), { requestInit: { headers } }),
  );
  return async <T = unknown>(tool: string, args: Record<string, unknown>): Promise<T> => {
    const { content, isError } = await client.callTool({ name: tool, arguments: args });
    const [answer] = content.map((part) => (part.type === 'text' ? part.text : ''));
    if (isError) throw new Error(answer);
    return JSON.parse(answer!) as T;
  };
}
export type Ai = Awaited<ReturnType<typeof connectAi>>;

/** The app asks for changes when the user comes back to it. Otherwise a test would wait for half a minute. */
export const comeBack = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('focus')));

/** Something on the page "AI activity". */
export const entry = (page: Page, title: string): Locator =>
  page.getByRole('listitem', { name: title });
export const press = (page: Page, button: string, title: string) =>
  page.getByRole('button', { name: `${button}: “${title}”` }).click();
export const notice = (page: Page, text: string): Locator =>
  page.getByRole('dialog', { name: text });
