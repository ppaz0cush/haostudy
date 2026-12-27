import { createRoute, z } from '@hono/zod-openapi';
import { requireOwnPractice } from '../auth/access';
import { changeHeaders, creationHeaders, editorOf, withVersion } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { idParam, pageQuery } from '../http/schemas';
import { deletionSchema } from '../shared/deletion';
import {
  addQuestion,
  changeQuestion,
  getQuestion,
  listQuestions,
  removeQuestion,
} from './questions';
import { addReview, changeReview, deleteReview, listAttempts, listReviews } from './reviews';
import {
  attemptPageSchema,
  newQuestionSchema,
  newReviewSchema,
  questionChangeSchema,
  questionDetailSchema,
  questionPageSchema,
  questionParts,
  questionQuery,
  questionSchema,
  reviewPageSchema,
  reviewSchema,
} from './schema';

const tags = ['Questions'];
const params = idParam('question', 'qst_stale_reads');
const reviewParams = idParam('review', 'rev_01');

const reviewRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/questions/{id}/reviews',
      tags,
      summary: 'List the reviews of a question',
      description: 'When the user has practiced it, and how well it went. The newest first',
      request: { params, query: z.strictObject(pageQuery) },
      responses: answers(reviewPageSchema, 'One page of reviews'),
    }),
    async (c) =>
      c.json(await listReviews(c.env.DB, c.req.valid('param').id, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/questions/{id}/attempts',
      tags,
      summary: 'List the attempts at a question',
      description:
        'When the user has answered it in writing and against the clock, as in an interview. The newest first. To compare one with the answer, read GET /documents/{id of the attempt} and GET /documents/{id of the question}',
      request: { params, query: z.strictObject(pageQuery) },
      responses: answers(attemptPageSchema, 'One page of attempts'),
    }),
    async (c) =>
      c.json(await listAttempts(c.env.DB, c.req.valid('param').id, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/questions/{id}/reviews',
      tags,
      summary: 'Record that the user has practiced a question',
      description:
        'Sets the confidence of the question, the date of the last review and their number. Only for practice that has really taken place, for example when you have asked the user the question; the confidence is their own judgment',
      request: { params, headers: creationHeaders, body: body(newReviewSchema) },
      responses: answers(reviewSchema, 'The review'),
    }),
    async (c) => {
      const review = c.req.valid('json');
      const editor = await editorOf(c, review);
      return c.json(withVersion(c, await addReview(editor, c.req.valid('param').id, review)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/reviews/{id}',
      tags,
      summary: 'Correct a review',
      description:
        'For a rating by mistake. The question follows if this is its last review; the date stays. Only for the user in the app, and for keys that he had before AIs could connect',
      middleware: requireOwnPractice,
      request: { params: reviewParams, headers: changeHeaders, body: body(newReviewSchema) },
      responses: answers(reviewSchema, 'The review as it is now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      return c.json(
        withVersion(c, await changeReview(editor, c.req.valid('param').id, change)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/reviews/{id}',
      tags,
      summary: 'Delete a review',
      description:
        'The question is as if this practice had not taken place. Only for the user in the app, and for keys that he had before AIs could connect',
      middleware: requireOwnPractice,
      request: { params: reviewParams, headers: changeHeaders },
      responses: answers(deletionSchema, 'What was deleted, and what has changed'),
    }),
    async (c) => c.json(await deleteReview(await editorOf(c), c.req.valid('param').id), 200),
  );

export const questionRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/questions',
      tags,
      summary: 'List questions',
      description:
        'All filters together have to apply. Answers are not part of a list. To find a question by its words, use GET /search',
      request: { query: questionQuery },
      responses: answers(questionPageSchema, 'One page of questions'),
    }),
    async (c) => c.json(await listQuestions(c.env.DB, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/questions',
      tags,
      summary: 'Create a question',
      description:
        'With its answer, if you send one. Search first whether the user has asked the same already',
      request: { headers: creationHeaders, body: body(newQuestionSchema) },
      responses: answers(questionSchema, 'The new question'),
    }),
    async (c) => {
      const draft = c.req.valid('json');
      return c.json(withVersion(c, await addQuestion(await editorOf(c, draft), draft)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/questions/{id}',
      tags,
      summary: 'Read a question',
      description: 'With its answer, its reviews and the titles of the concepts that it is about',
      request: { params, query: questionParts },
      responses: answers(questionDetailSchema, 'The question'),
    }),
    async (c) => {
      const question = await getQuestion(
        c.env.DB,
        c.req.valid('param').id,
        c.req.valid('query').include,
      );
      return c.json(withVersion(c, question), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/questions/{id}',
      tags,
      summary: 'Change a question',
      description:
        'Only the fields that you send change. The answer has an address of its own: /documents/{id of the question}',
      request: { params, headers: changeHeaders, body: body(questionChangeSchema) },
      responses: answers(questionSchema, 'The question as it is now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      return c.json(
        withVersion(c, await changeQuestion(editor, c.req.valid('param').id, change)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/questions/{id}',
      tags,
      summary: 'Delete a question',
      description:
        'Its reviews and attempts are deleted with it. The text of its answer is kept until the user removes it. If the user only wants it out of the way, set `archived` instead',
      request: { params, headers: changeHeaders },
      responses: answers(deletionSchema, 'What was deleted, and what has changed'),
    }),
    async (c) => c.json(await removeQuestion(await editorOf(c), c.req.valid('param').id), 200),
  )
  .route('/', reviewRoutes);
