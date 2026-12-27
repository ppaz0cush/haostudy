import {
  createMcpHandler,
  ProtocolError,
  ProtocolErrorCode,
  Server,
} from '@modelcontextprotocol/server';
import type { z } from '@hono/zod-openapi';
import { ApiError, explainDatabaseError } from '../http/errors';
import { describeTool } from './describe';
import { INSTRUCTIONS } from './instructions';
import { Answer, type Content, type Tool, type ToolContext } from './tool';
import { TOOLS } from './tools';
import { OPEN_TAB_TOOLS } from './tools/open-tab';
import { createTranslator } from './words';

const inToolWords = createTranslator(TOOLS);

/** Always the same, so it is made while the server starts, and not out of the time that a request has. */
const prepare = (tools: readonly Tool[]) => ({
  list: tools.map(describeTool).map((tool) => ({
    ...tool,
    description: inToolWords(tool.description),
  })),
  byName: new Map(tools.map((tool) => [tool.name, tool])),
});
const ON_WEBSITE = prepare(TOOLS);
const ON_OWN_COMPUTER = prepare([...TOOLS, ...OPEN_TAB_TOOLS]);

interface Result {
  content: Content[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
  [more: string]: unknown;
}

const problem = (text: string): Result => ({
  content: [{ type: 'text', text: inToolWords(text) }],
  isError: true,
});

const describeIssue = (issue: z.core.$ZodIssue): string =>
  issue.code === 'unrecognized_keys'
    ? `${issue.keys.map((key) => [...issue.path, key].join('.')).join(', ')}: there is no such field`
    : `${issue.path.join('.') || 'arguments'}: ${issue.message}`;

/** What does not work is an answer like any other, because the AI can do something about it. */
async function callTool(tool: Tool, context: ToolContext, given: unknown): Promise<Result> {
  if (tool.effect !== 'reads' && context.session.permission !== 'write') {
    return problem(
      `Nothing was changed: “${context.session.name}” may only read in HaoStudy. The user can change that in the app under Settings, AI access. It counts at once, without connecting again`,
    );
  }
  const input = tool.input.safeParse(given);
  if (!input.success) {
    return problem(input.error.issues.slice(0, 5).map(describeIssue).join('; '));
  }
  try {
    const found = await tool.run(context, input.data);
    const { value, content } = found instanceof Answer ? found : new Answer(found);
    return {
      content: [{ type: 'text', text: JSON.stringify(value) }, ...content],
      ...(tool.output && { structuredContent: value as Record<string, unknown> }),
    };
  } catch (error) {
    const known = error instanceof ApiError ? error : explainDatabaseError(error);
    if (known) return problem(known.message);
    // Never what was asked for: it is the user's knowledge.
    const { message, stack } = error as Error;
    console.error(JSON.stringify({ event: 'tool_failed', tool: tool.name, message, stack }));
    return problem('Something unexpected happened on the server. Trying again may help');
  }
}

interface Extra extends Record<string, unknown> {
  context: ToolContext;
}

/**
 * Speaks the Model Context Protocol, the present version and those before, with a library that its authors maintain. It keeps nothing between two requests, so
 * it does not matter which of Cloudflare's computers answers.
 */
const handler = createMcpHandler(
  ({ authInfo }) => {
    const { context } = authInfo!.extra as Extra;
    const server = new Server(
      { name: 'haostudy', title: 'HaoStudy', version: '1.0.0' },
      { capabilities: { tools: {} }, instructions: INSTRUCTIONS },
    );
    const { list, byName } =
      context.env.ENVIRONMENT === 'production' ? ON_WEBSITE : ON_OWN_COMPUTER;
    server.setRequestHandler('tools/list', () => ({ tools: list }));
    server.setRequestHandler('tools/call', ({ params }) => {
      const tool = byName.get(params.name);
      if (!tool) {
        throw new ProtocolError(ProtocolErrorCode.InvalidParams, `Unknown tool: ${params.name}`);
      }
      return callTool(tool, context, params.arguments ?? {});
    });
    return server;
  },
  {
    onerror: (error) => console.warn(JSON.stringify({ event: 'mcp', message: error.message })),
    // The tools only change with a new version of the app, so nobody has to wait for news with an open connection.
    maxSubscriptions: 0,
  },
);

export const answerAi = (request: Request, context: ToolContext): Promise<Response> =>
  handler.fetch(request, {
    authInfo: {
      // It was checked already, and nobody behind this needs it.
      token: '',
      clientId: context.session.id,
      scopes: [context.session.permission],
      extra: { context } satisfies Extra,
    },
  });
