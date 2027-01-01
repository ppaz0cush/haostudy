import { createRoute } from '@hono/zod-openapi';
import { changeHeaders, creationHeaders, editorOf, withVersion } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { idParam } from '../http/schemas';
import { deletionSchema } from '../shared/deletion';
import { addConcept, changeConcept, getConcept, listConcepts, removeConcept } from './concepts';
import {
  conceptChangeSchema,
  conceptDetailSchema,
  conceptPageSchema,
  conceptParts,
  conceptQuery,
  conceptSchema,
  newConceptSchema,
} from './schema';

const tags = ['Concepts'];
const params = idParam('concept', 'cpt_cache_aside');

export const conceptRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/concepts',
      tags,
      summary: 'List concepts',
      description:
        'All filters together have to apply. Texts are not part of a list. To find a concept by its words, use GET /search. What to practice: due=true&sort=practice',
      request: { query: conceptQuery },
      responses: answers(conceptPageSchema, 'One page of concepts'),
    }),
    async (c) => c.json(await listConcepts(c.env.DB, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/concepts',
      tags,
      summary: 'Create a concept',
      description:
        'With the text of its page, if you send one. Search first whether it exists already. No two concepts share a name, and `otherNames` count as well: a second one is refused, with the id of the first',
      request: { headers: creationHeaders, body: body(newConceptSchema) },
      responses: answers(conceptSchema, 'The new concept'),
    }),
    async (c) => {
      const draft = c.req.valid('json');
      return c.json(withVersion(c, await addConcept(await editorOf(c, draft), draft)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/concepts/{id}',
      tags,
      summary: 'Read a concept',
      description:
        'With everything around it: its text as Markdown, its lines, its topics, and the pages that lead to it. `version` belongs to the concept itself; the others have their own',
      request: { params, query: conceptParts },
      responses: answers(conceptDetailSchema, 'The concept'),
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      return c.json(
        withVersion(c, await getConcept(c.env.DB, id, c.req.valid('query').include)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/concepts/{id}',
      tags,
      summary: 'Change a concept',
      description:
        'Only the fields that you send change. A name that another concept has is refused, with the id of that one',
      request: { params, headers: changeHeaders, body: body(conceptChangeSchema) },
      responses: answers(conceptSchema, 'The concept as it is now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      return c.json(
        withVersion(c, await changeConcept(editor, c.req.valid('param').id, change)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/concepts/{id}',
      tags,
      summary: 'Delete a concept',
      description:
        'Its page with all drawings, its lines and its results go with it. In drawings of other pages, its node stays as text. Everything is in the trash until the user empties it',
      request: { params, headers: changeHeaders },
      responses: answers(deletionSchema, 'What was deleted, and what has changed'),
    }),
    async (c) => c.json(await removeConcept(await editorOf(c), c.req.valid('param').id), 200),
  );
