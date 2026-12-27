/**
 * What an AI can do with the app. The server (`mcp/`) offers these definitions, also while no tab
 * is open, and checks the arguments against them; the tab carries the calls out.
 *
 * The server loads this file without the app's build, so it must not import anything.
 */
const COLLECTIONS = [
  'topics',
  'subpages',
  'concepts',
  'relationshipTypes',
  'relationships',
  'boards',
  'boardNodes',
  'questions',
  'questionReviews',
  'attempts',
  'savedViews',
  'templates',
  'documents',
  'drawings',
  'attachments',
] as const;
export type ReadableCollection = (typeof COLLECTIONS)[number];

const SEARCH_TYPES = ['concept', 'question', 'topic', 'board'] as const;

const id = (description: string) => ({ type: 'string', minLength: 1, description });
const count = (maximum: number, standard: number) => ({
  type: 'integer',
  minimum: 1,
  maximum,
  description: `At most ${maximum}. Default: ${standard}.`,
});
const offset = {
  type: 'integer',
  minimum: 0,
  description: 'How many to skip: the `next` of the page before.',
};
const object = <P extends Record<string, unknown>>(
  properties: P,
  required: (keyof P & string)[] = [],
) => ({ type: 'object' as const, properties, required, additionalProperties: false });

interface ToolDefinition {
  title: string;
  description: string;
  /** Assistants are told, and may ask the user before they call such a tool. */
  changesData: boolean;
  inputSchema: object;
}

export const TOOLS = {
  get_overview: {
    title: 'Overview',
    description:
      'Start here. What the words mean, how much there is, all topics and kinds of connection with their ids, and how well the user knows each topic. collections says how many records list_records can list.',
    changesData: false,
    inputSchema: object({}),
  },
  search: {
    title: 'Search',
    description:
      'Finds concepts, questions, topics and boards by their titles, descriptions and the full text of their documents, answers and drawings. All words must occur, ten at most. Returns ids for get_record, best matches first.',
    changesData: false,
    inputSchema: object(
      {
        query: { type: 'string', minLength: 1 },
        types: { type: 'array', items: { type: 'string', enum: SEARCH_TYPES } },
        archived: { type: 'string', enum: ['any', 'no', 'yes'], description: 'Default: any.' },
        offset,
        limit: count(50, 20),
      },
      ['query'],
    ),
  },
  list_records: {
    title: 'List records',
    description:
      'Lists every record of one collection as it is stored, page by page. Documents and drawings come with their plain text instead of their full content, attachments without the file. Use get_record for everything about one item.',
    changesData: false,
    inputSchema: object(
      {
        collection: { type: 'string', enum: COLLECTIONS },
        topic_id: id(
          'Only records that belong to this topic. Works for concepts, questions and boards.',
        ),
        offset,
        limit: count(200, 50),
      },
      ['collection'],
    ),
  },
  get_record: {
    title: 'Read one item',
    description:
      'Everything about one item, whatever it is. A concept comes with its document as Markdown, connections, boards and questions; a question with its answer, concepts and reviews, where a confidence goes from 1 (blank) to 5 (fluent); both with the texts that link to them in mentionedIn; a board with its concepts, positions and connections; a topic with everything that belongs to it. What is archived is included, and has the date in archivedAt. isComplete: false says that a text contains something that Markdown cannot express, such as a color or the width of an image; the id of the document with raw returns the original. Works with any id: cpt_, qst_, brd_, top_, doc_, drw_, att_ and so on.',
    changesData: false,
    inputSchema: object(
      {
        id: id('For example "cpt_redis".'),
        raw: {
          type: 'boolean',
          description: 'Return the stored record only, with the original blocks of a document.',
        },
      },
      ['id'],
    ),
  },
  get_graph: {
    title: 'Knowledge graph',
    description:
      'The concepts around a concept or a question, step by step, and all connections between them. The most connected come first when there are more than the limit, and total says how many there are. Archived concepts are left out.',
    changesData: false,
    inputSchema: object(
      {
        id: id('A concept (cpt_…) or a question (qst_…).'),
        depth: { type: 'integer', minimum: 1, maximum: 4, description: 'Steps. Default: 1.' },
        direction: { type: 'string', enum: ['any', 'outgoing', 'incoming'] },
        limit: count(300, 100),
      },
      ['id'],
    ),
  },
  get_attachment: {
    title: 'Read a file',
    description:
      'An image or another file from a document. Documents refer to them as attachment:<id>.',
    changesData: false,
    inputSchema: object({ id: id('For example "att_redis-cluster".') }, ['id']),
  },
  get_settings: {
    title: 'Settings',
    description:
      'The configuration of the app: preferences, current table filters and layouts, saved views, practice options, keyboard shortcuts, version and whether everything is saved.',
    changesData: false,
    inputSchema: object({}),
  },
  get_screen: {
    title: 'What the user sees',
    description:
      'The page that is open right now: address, side panel, selection, and the visible content as text. Buttons are written as [Name], input fields as Name: value.',
    changesData: false,
    inputSchema: object({}),
  },
  navigate: {
    title: 'Open something in the app',
    description:
      'Shows an item or a page to the user and returns the new screen. Changes only what is displayed, never the data. Refused while the user is writing or drawing in the app. Give either an id or a path.',
    changesData: false,
    inputSchema: object({
      id: id('A concept, question, board, topic or subpage.'),
      view: {
        type: 'string',
        enum: ['page', 'side_panel', 'graph'],
        description:
          'How to open the id. side_panel keeps the current page. side_panel and graph work for concepts and questions. Default: page.',
      },
      path: {
        type: 'string',
        pattern: '^/',
        description:
          'A page of the app: /knowledge, /questions, /boards, /revision, /settings/appearance …',
      },
    }),
  },
} as const satisfies Record<string, ToolDefinition>;

export type ToolName = keyof typeof TOOLS;

/**
 * A page that was not reloaded after an update still has the tools from before. It would answer
 * differently from what the server has announced to the assistant.
 */
export const TOOLS_VERSION = JSON.stringify(TOOLS);
export const PAGE_IS_OUTDATED = 'HaoStudy was updated. Ask the user to reload its page.';

/** What the tab returns, in the format of the protocol. */
export type ToolContent =
  { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string };

export const MCP_PATH = '/mcp';
/** Where tabs connect to the server. */
export const TAB_PATH = '/mcp/tab';

export type TabMessage =
  /** Pages from before the version was sent do not have one. */
  | { type: 'hello'; token: string; focusedAt: number; version?: string }
  | { type: 'focused'; at: number }
  /** The page is awake. It waits for `go`, because the answer may come too late. */
  | { type: 'ready'; id: number }
  /** It is awake, but cannot answer. Another tab can be asked. */
  | { type: 'unable'; id: number; reason: string }
  | { type: 'done'; id: number; content: ToolContent[] }
  | { type: 'failed'; id: number; message: string };

export type ServerMessage =
  | { type: 'welcome' }
  | { type: 'call'; id: number; tool: ToolName; args: Record<string, unknown> }
  /**
   * The call is still wanted. A suspended page may wake up much later, and must do nothing then.
   * Times cannot tell: the server and the browser can have different clocks (WSL and Windows).
   */
  | { type: 'go'; id: number };
