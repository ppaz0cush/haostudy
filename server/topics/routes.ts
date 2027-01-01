import { createRoute, z } from '@hono/zod-openapi';
import { changeHeaders, creationHeaders, editorOf, withVersion } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { idParam, pageQuery } from '../http/schemas';
import { deletionSchema } from '../shared/deletion';
import { newTopicSchema, topicChangeSchema, topicPageSchema, topicSchema } from './schema';
import { addTopic, changeTopic, getTopic, listTopics, removeTopic } from './topics';

const tags = ['Topics'];
const params = idParam('topic', 'top_caching');

export const topicRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/topics',
      tags,
      summary: 'List topics',
      description:
        'All topics in the order of their tree: each one is followed by those below it. GET /overview says in addition how much is in each',
      request: { query: z.strictObject(pageQuery) },
      responses: answers(topicPageSchema, 'One page of topics'),
    }),
    async (c) => c.json(await listTopics(c.env.DB, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/topics',
      tags,
      summary: 'Create a topic',
      description: 'It gets the last place unless you say otherwise',
      request: { headers: creationHeaders, body: body(newTopicSchema) },
      responses: answers(topicSchema, 'The new topic'),
    }),
    async (c) => {
      const draft = c.req.valid('json');
      return c.json(withVersion(c, await addTopic(await editorOf(c, draft), draft)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/topics/{id}',
      tags,
      summary: 'Read a topic',
      description:
        'What is about it, and about the topics below it: GET /concepts?topicIds=…',
      request: { params },
      responses: answers(topicSchema, 'The topic'),
    }),
    async (c) => c.json(withVersion(c, await getTopic(c.env.DB, c.req.valid('param').id)), 200),
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/topics/{id}',
      tags,
      summary: 'Change a topic',
      description:
        'Only the fields that you send change. With another `parentId`, it moves with everything below it. To give a concept a topic, change `topicIds` of the concept',
      request: { params, headers: changeHeaders, body: body(topicChangeSchema) },
      responses: answers(topicSchema, 'The topic as it is now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      return c.json(
        withVersion(c, await changeTopic(editor, c.req.valid('param').id, change)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/topics/{id}',
      tags,
      summary: 'Delete a topic',
      description:
        'Only the topic itself: its concepts get the topic above it, and the topics below it move there',
      request: { params, headers: changeHeaders },
      responses: answers(deletionSchema, 'What was deleted, and what lost the topic'),
    }),
    async (c) => c.json(await removeTopic(await editorOf(c), c.req.valid('param').id), 200),
  );
