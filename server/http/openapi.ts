import type { OpenAPIHono } from '@hono/zod-openapi';
import { API_PATH, currentSchemaVersion } from '@/contract';
import { sendJson, type AppEnv } from './router';

/** Written for somebody who has nothing but this document. */
const DESCRIPTION = `HaoStudy is the knowledge base of one person, who also practices for interviews with it. Whatever the user can do in the app is possible here too, except draw, because arranging shapes takes more computing than the free plan of this server has: drawings can be read, and a diagram can be written in Mermaid instead, as a block of a text. Only he himself, signed in with his password, makes something public, deletes for good, replaces all data, and decides who gets in. Do only what he has asked for: without that, make no line between concepts and set no status.

**Key.** Send \`Authorization: Bearer hsk_…\`. The user creates a key in the app under Settings, AI access.

**Where to start.** \`GET /overview\` explains the words and lists all topics, fields, folders and kinds of line. \`GET /search\` finds things by their words. \`GET /concepts/{id}\` returns a concept with its page, its lines and where it appears.

**How things belong together.** Everything is a concept: an idea, a question, a wiki, a template. Its type says which. It exists once, and has a name, one page, topics and fields. For a question, the name is the question and the page is the answer. Topics are a tree, and whoever asks for one finds what is about those below it as well. Fields are what the user notes about every concept; he can make his own. Folders contain table views, and a table view is a list of concepts with a filter of its own; neither contains a concept. A line says how two concepts relate, in words that read like a sentence. Drawings are on pages, and what is drawn can lead to a concept. Results say how well he knew a concept when he practiced it. A text can link to a concept, with \`[Redis](/concepts/<id>)\`; that is a link in a sentence, no line.

**Two workspaces.** This is Tech. Life is a second one, for everything else, such as finances. It has the same routes below \`/life/api/v1\` instead of \`/api/v1\`, with data of its own and without practice. Nothing of one is ever found in the other. Only use Life when he speaks of it.

**Changing.** Only the fields that you send change; a list, such as \`topicIds\`, is replaced as a whole. The open app shows a change within seconds, with the name of the key as its author. Every record has a \`version\`: send it as \`If-Match\` if your change depends on what you have read. Send an \`Idempotency-Key\` if you may have to repeat a request.

**Texts** consist of blocks. To correct one paragraph, read \`GET /documents/{id}?format=parts\` and replace only that block. Markdown cannot express everything that a text can have, for example colors. Nothing gets lost by accident: such a request is refused, and the error says which blocks it is about.

**Errors** say in \`error.message\` what to do differently. A request that is refused has changed nothing.

**Taking back.** Every answer to a changed text contains the blocks that were there before, which you can send again. The user finds what was deleted in the trash of the app, and the text before each of your changes in the history of the concept. After two days, only the last version of each day stays.

**This is what the user knows, in the user's words.** Search before you create something, because it may exist already. Do not correct, rephrase, translate, merge or delete anything that you were not asked to.`;

const TAGS = {
  'Overview and search': 'What there is, and how to find it',
  Concepts: 'What the user learns, practices or keeps, each with a page',
  Topics: 'What concepts are about, as a tree',
  Fields: 'What is noted about every concept, with the types of concepts',
  'Folders and table views': 'The left side of the app: lists of concepts with their filters',
  Lines: 'How concepts relate to each other, and the kinds of these lines',
  Practice: 'How well the user knew a concept, each time that he has practiced it',
  Documents: 'The texts on the pages of concepts',
  Drawings:
    'What is drawn on these pages. It can only be read, because arranging shapes takes too much computing',
  Files: 'Images and other files that texts show',
  'History and trash': 'Earlier versions, and what was deleted',
  Restoring: 'Bringing back what was deleted, or how something was before',
  'AI activity': 'What AIs and programs have changed, and taking it back',
  Synchronization: 'How the app itself loads and saves. Programs do not need this',
  Settings: 'What the user has chosen for the app, and how much space is used',
  Sharing:
    'Which concepts everybody can read who has their link. Only the user can use this, in the app: no key and no AI',
  Render:
    'Whole pages of HTML, which belong to no workspace. Only the user can open them, until he makes one public in the app',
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
