import { z } from '@hono/zod-openapi';
import { dates, named, pageOf, versionField } from '../http/schemas';

const templateSchema = named(
  'Template',
  z
    .object({
      id: z.string(),
      version: versionField,
      name: z.string(),
      markdown: z.string().meta({
        description:
          'What a text starts with, usually headings with nothing below them. GET /documents/{id} with the id of the template has it in other formats',
      }),
      ...dates,
    })
    .meta({ description: 'What the user starts a kind of text with. He changes them in the app' }),
  {
    id: 'tpl_design',
    version: '412-3f9a1c07',
    name: 'Design problem',
    markdown: '## Functional requirements\n\n## Core entities\n\n## API\n',
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-20T17:05:12.000Z',
  },
);
export type TemplateAnswer = z.output<typeof templateSchema>;
export const templatePageSchema = pageOf(templateSchema);
