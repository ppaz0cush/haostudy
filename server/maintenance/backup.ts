import { createRoute, z } from '@hono/zod-openapi';
import { readStoredFile } from '../files/files';
import { ApiError } from '../http/errors';
import { answers, createRouter, described } from '../http/router';
import { readSchema, readTablePage, type TablePage } from './tables';

const tags = ['Maintenance'];

const keyInJson = z.string().transform((text, context) => {
  try {
    return z.array(z.union([z.string(), z.number()])).parse(JSON.parse(text));
  } catch {
    context.addIssue('is not the `next` of a page');
    return z.NEVER;
  }
});

/**
 * Everything that is stored, for `npm run tool -- backup --from <address>`. A program with a key can read all of it anyway,
 * except for the history of the past, which would be lost without this.
 */
export const backupRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/backup/schema',
      tags,
      summary: 'The SQL that creates an empty database like this one',
      responses: answers(z.object({ statements: z.array(z.string()) }), 'In the right order'),
    }),
    async (c) => c.json({ statements: await readSchema(c.env.DB) }, 200),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/backup/tables/{table}',
      tags,
      summary: 'A table of the database as it is stored, page by page. Not those about signing in',
      request: {
        params: z.object({ table: z.string() }),
        query: z.object({
          after: keyInJson
            .optional()
            .meta({ description: 'The `next` of the page before, as JSON' }),
          limit: z.coerce.number().int().min(1).max(5000).default(100),
        }),
      },
      responses: answers(described<TablePage>('A page of rows'), 'Ordered by the primary key'),
    }),
    async (c) => {
      const { after = [], limit } = c.req.valid('query');
      return c.json(await readTablePage(c.env.DB, c.req.valid('param').table, after, limit), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/backup/files/{sha256}',
      tags,
      summary: 'The content of a file by its checksum, also when only earlier data uses it',
      request: { params: z.object({ sha256: z.string().regex(/^[0-9a-f]{64}$/) }) },
      responses: {
        200: {
          description: 'The file',
          content: {
            'application/octet-stream': {
              schema: z.any().meta({ type: 'string', format: 'binary' }),
            },
          },
        },
      },
    }),
    async (c) => {
      const content = await readStoredFile(c.env.FILES, c.req.valid('param').sha256);
      if (!content) throw new ApiError('not_found', 'This file is not stored');
      return new Response(content.body, {
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(content.size),
          // It can come from anywhere, so no browser may show it as a page of this app.
          'Content-Disposition': 'attachment',
        },
      });
    },
  );
