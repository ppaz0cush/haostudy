import type { OpenAPIHono } from '@hono/zod-openapi';
import { API_PATH, currentSchemaVersion } from '@/contract';
import { sendJson, type AppEnv } from './router';

/** Written for somebody who has nothing but this document. */
const DESCRIPTION = `HaoStudy is the knowledge base of one person, who also revises for interviews with it. Whatever the user can do in the app is possible here too, except drawing: he makes boards, places concepts on them, draws and connects concepts himself, because he learns by it. All of that can be read.

**Key.** Send \`Authorization: Bearer hsk_…\`. The user creates a key in the app under Settings, AI access.

**Where to start.** \`GET /overview\` explains the words and lists all topics and kinds of connection. \`GET /search\` finds things by their words. \`GET /concepts/{id}\` returns a concept with its text, connections, boards and questions. \`GET /mentions\` finds the texts that link to it.

**How things belong together.** A concept is one piece of knowledge and exists once. Topics group concepts and questions. Subpages are the pages that the user has made in Knowledge, Questions and Boards, one in another at most; what is on them was put there by hand. A connection links two concepts with words that read like a sentence. A board shows concepts and the connections between them, and frames can group them there under a title. A question belongs to any number of concepts, and reviews say how well the user could answer it. An attempt is what the user wrote to answer it from memory. The long text of a concept, the answer to a question and an attempt are documents. A text can link to a concept or question, with \`[Redis](/concepts/<id>)\` or \`[…](/questions/<id>)\`; that is a link in a sentence, not a connection. A template has the headings that the user wants to start such a text with.

**Draft** is a second workspace of the user, for ideas in life, such as finances. Much of it is thrown away, and what matters stays. All routes for knowledge exist there as well, below \`/draft/api/v1\` instead of \`/api/v1\`, with data of its own and without questions.

**The Wiki** is a third one, for texts about system design, in the same way below \`/wiki/api/v1\`. What the app calls a wiki is a concept there, and a tag is a topic. It has no questions, boards, connections or kinds of connection, and an error says so. Nothing in one workspace is ever found in another. Only use one of these two when he speaks of it.

**Tech and Life**, below \`/tech/api/v1\` and \`/life/api/v1\`, are to take the place of all three. Everything is a concept there, so they have no questions, boards, templates, views and subpages, and an error says so.

**Changing.** Only the fields that you send change; a list, such as \`topicIds\`, is replaced as a whole. The open app shows a change within seconds, with the name of the key as its author. Every record has a \`version\`: send it as \`If-Match\` if your change depends on what you have read. Send an \`Idempotency-Key\` if you may have to repeat a request.

**Texts** consist of blocks. To correct one paragraph, read \`GET /documents/{id}?format=parts\` and replace only that block. For a new text, look whether one of \`GET /templates\` fits, and use its headings. Markdown cannot express everything that a text can have, for example colors. Nothing gets lost by accident: such a request is refused, and the error says which blocks it is about.

**Errors** say in \`error.message\` what to do differently. A request that is refused has changed nothing.

**Taking back.** Every answer to a changed text contains the blocks that were there before, which you can send again. The user finds what was deleted in the trash of the app, and the text before each of your changes in the version history of the concept or question. After two days, only the last version of each day stays. A single review is not in the trash.

**This is what the user knows, in the user's words.** Search before you create something, because it may exist already. Do not correct, rephrase, translate, merge or delete anything that you were not asked to.`;

const TAGS = {
  'Overview and search': 'What there is, and how to find it',
  Concepts: 'Pieces of knowledge, each with a short description and a longer text',
  Topics: 'Groups of concepts and questions. Something can belong to several',
  Subpages: 'The pages that the user has made in Knowledge, Questions and Boards',
  Connections: 'How concepts relate to each other, and the kinds of connection there are',
  Questions: 'What the user practices, with the answers and how well it went',
  Boards:
    'Arrangements of concepts. A concept can be on many boards and stays the same one. A board with the type `drawing` is a free drawing instead, with the id `drawingId`, see Drawings',
  Views: 'The selections of concepts, questions and boards that the user looks at often',
  Documents: 'The long texts: those of concepts, the answers to questions, and attempts at them',
  Templates: 'The headings that the user starts such a text with',
  Drawings: 'Drawings inside of texts. They can only be read here; the user draws in the app',
  Files: 'Images and other files that texts show',
  'History and trash': 'Earlier versions, and what was deleted',
  Restoring: 'Bringing back what was deleted, or how something was before',
  'AI activity': 'What AIs and programs have changed, and taking it back',
  Synchronization: 'How the app itself loads and saves. Programs do not need this',
  Settings: 'What the user has chosen for the app, and how much space is used',
  Render:
    'Pages of HTML that everybody can open who has their link. Only the user can use this, in the app: no key and no AI',
  Account: 'Signing in, and keys for programs',
  Maintenance: 'Whether the server works',
};

type Document = ReturnType<OpenAPIHono<AppEnv>['getOpenAPI31Document']>;

/** Says everything once: an agent pays for each word that it has to read. */
function withoutRepetitions({ paths = {}, components = {}, ...document }: Document): Document {
  const shared: NonNullable<typeof components.parameters> = {};
  const responses: NonNullable<typeof components.responses> = {};
  const operations = Object.values(paths).flatMap((path) => [
    path.get,
    path.post,
    path.put,
    path.patch,
    path.delete,
  ]);
  for (const operation of operations) {
    operation?.parameters?.forEach((parameter, index, parameters) => {
      if ('$ref' in parameter) return;
      if (parameter.schema && 'description' in parameter.schema) {
        const { description, ...schema } = parameter.schema;
        parameters[index] = { ...parameter, schema, ...(description && { description }) };
      }
      // Those that are the same everywhere. The limit is not: the search has a smaller one than the lists.
      if (parameter.in !== 'header' && parameter.name !== 'offset') return;
      shared[parameter.name] ??= parameters[index]!;
      parameters[index] = { $ref: `#/components/parameters/${parameter.name}` };
    });
    // Every route fails in the same way (`router.ts`).
    if (operation?.responses?.default) {
      responses.Error ??= operation.responses.default;
      operation.responses.default = { $ref: '#/components/responses/Error' };
    }
  }
  return { ...document, paths, components: { ...components, parameters: shared, responses } };
}

/** Offers a description of all routes that `api` will have, for programs and AI agents. */
export function describeApi(api: OpenAPIHono<AppEnv>): void {
  api.openAPIRegistry.registerComponent('securitySchemes', 'key', {
    type: 'http',
    scheme: 'bearer',
  });
  // Always the same, and too much work to do it for every request.
  let text: string | undefined;
  api.get('/openapi.json', (c) => {
    text ??= JSON.stringify(
      withoutRepetitions(
        api.getOpenAPI31Document({
          openapi: '3.1.0',
          info: {
            title: 'HaoStudy',
            version: String(currentSchemaVersion()),
            description: DESCRIPTION,
          },
          servers: [{ url: API_PATH }],
          security: [{ key: [] }],
          tags: Object.entries(TAGS).map(([name, description]) => ({ name, description })),
        }),
      ),
    );
    return sendJson(c, text);
  });
}
