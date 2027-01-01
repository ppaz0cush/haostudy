import {
  createMcpHandler,
  ProtocolError,
  ProtocolErrorCode,
  Server,
} from '@modelcontextprotocol/server';
import { ApiError, explainDatabaseError, logFailure } from '../http/errors';
import { describeTool } from './describe';
import { INSTRUCTIONS } from './instructions';
import { describeIssues } from '../http/issues';
import { MAX_ANSWER } from './size';
import { Answer, type Content, type Tool, type ToolContext } from './tool';
import { TOOLS } from './tools';
import { GONE, ONLY_THE_USER_DRAWS } from './tools/gone';
import { OPEN_TAB_TOOLS } from './tools/open-tab';
import { createTranslator } from './words';

const inToolWords = createTranslator(TOOLS);

/** Always the same, so it is made while the server starts, and not out of the time that a request has. */
const prepare = (tools: readonly Tool[]) => ({
  list: tools
    .map(describeTool)
    .map((tool) => JSON.parse(inToolWords(JSON.stringify(tool))) as typeof tool),
  byName: new Map(tools.map((tool) => [tool.name, tool])),
});
const ON_WEBSITE = prepare(TOOLS);
/** Only `npm run dev` has the one for drawing. When something is built, nothing of it is left. */
const FOR_TESTING = import.meta.env.DEV ? [(await import('../testing/draw-tool')).drawTool] : [];
const ONLY_ON_OWN_COMPUTER = prepare([...OPEN_TAB_TOOLS, ...FOR_TESTING]);
const ON_OWN_COMPUTER: typeof ON_WEBSITE = {
  list: [...ON_WEBSITE.list, ...ONLY_ON_OWN_COMPUTER.list],
  byName: new Map([...ON_WEBSITE.byName, ...ONLY_ON_OWN_COMPUTER.byName]),
};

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

/** What does not work is an answer like any other, because the AI can do something about it. */
export async function callTool(tool: Tool, context: ToolContext, given: unknown): Promise<Result> {
  if (tool.effect !== 'reads' && context.session.permission !== 'write') {
    return problem(
      `Nothing was changed: “${context.session.name}” may only read in HaoStudy. The user can change that in the app under Settings, AI access. It counts at once, without connecting again`,
    );
  }
  const input = tool.input.safeParse(given);
  if (!input.success) {
    return problem([describeIssues(input.error), tool.ifWrong].filter(Boolean).join('. '));
  }
  try {
    const found = await tool.run(context, input.data);
    const { value, content: more } = found instanceof Answer ? found : new Answer(found);
    const content: Content[] = [{ type: 'text', text: JSON.stringify(value) }, ...more];
    const length = content.reduce(
      (sum, part) => sum + (part.type === 'text' ? part.text.length : 0),
      0,
    );
    if (length > MAX_ANSWER) {
      // Tools make parts and pages themselves, so this one has forgotten something.
      console.error(JSON.stringify({ event: 'answer_too_long', tool: tool.name, length }));
      return problem(
        `The answer would have ${length} characters, and ${MAX_ANSWER} is the most. Ask for less: a smaller \`limit\`, fewer steps, or one thing at a time`,
      );
    }
    return {
      content,
      ...(tool.output && { structuredContent: value as Record<string, unknown> }),
    };
  } catch (error) {
    const refusal = error instanceof ApiError ? error : null;
    const known = refusal ?? explainDatabaseError(error);
    // A wrong input is part of daily life here: the AI is told, and tries again.
    if (known?.code !== 'bad_request') {
      logFailure(error as Error, { event: 'tool_failed', tool: tool.name }, { refusal, known });
    }
    return problem(
      known?.message ?? 'Something unexpected happened on the server. Trying again may help',
    );
  }
}

/**
 * Older versions of the protocol send several calls in one request. A hundred large ones would need far more computing than one request may, and a
 * good part of what may be read in a day.
 */
const MOST_CALLS = 10;

interface Extra extends Record<string, unknown> {
  context: ToolContext;
  /** How many calls this request has had so far. */
  calls: number;
}

/**
 * Speaks the Model Context Protocol, the present version and those before, with a library that its authors maintain. It keeps nothing between two requests, so
 * it does not matter which of Cloudflare's computers answers.
 */
const handler = createMcpHandler(
  ({ authInfo }) => {
    const extra = authInfo!.extra as Extra;
    const { context } = extra;
    const server = new Server(
      { name: 'haostudy', title: 'HaoStudy', version: '1.0.0' },
      { capabilities: { tools: {} }, instructions: INSTRUCTIONS },
    );
    const { list, byName } =
      context.env.ENVIRONMENT === 'production' ? ON_WEBSITE : ON_OWN_COMPUTER;
    server.setRequestHandler('tools/list', () => ({ tools: list }));
    server.setRequestHandler('tools/call', ({ params }) => {
      const tool = byName.get(params.name);
      if (GONE.has(params.name)) return problem(`Nothing was done. ${ONLY_THE_USER_DRAWS}`);
      if (!tool) {
        throw new ProtocolError(ProtocolErrorCode.InvalidParams, `Unknown tool: ${params.name}`);
      }
      extra.calls += 1;
      if (extra.calls > MOST_CALLS) {
        return problem(`Nothing was done: at most ${MOST_CALLS} calls fit into one request`);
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
      extra: { context, calls: 0 } satisfies Extra,
    },
  });
