import { z } from '@hono/zod-openapi';
import { blocksToMarkdown, type DocBlock } from '@/domain';
import { dates, idList, named, pageOf, versionField } from '../http/schemas';
import type { Complete, Found } from '../shared/selection';

const content = {
  name: z.string().trim().min(1).meta({
    description: 'The kind of text that it is for, such as "Design problem"',
  }),
  topicIds: idList.meta({
    description:
      'The topics that a concept gets when the user starts it with this template. The list is replaced as a whole, so send all of them. Concepts that were started with it before keep theirs',
  }),
  order: z.number().meta({
    description: 'The place in the list, lowest first. Can be a decimal',
  }),
};

export const templateSchema = named(
  'Template',
  z
    .object({
      id: z.string(),
      version: versionField,
      ...content,
      markdown: z.string().meta({
        description:
          'What a text starts with, usually headings with nothing below them. GET /documents/{id} with the id of the template has it in other formats',
      }),
      ...dates,
    })
    .meta({ description: 'What the user starts a kind of text with' }),
  {
    id: 'tpl_design',
    version: '412-3f9a1c07',
    name: 'Design problem',
    topicIds: ['top_system_design'],
    order: 0,
    markdown: '## Functional requirements\n\n## Core entities\n\n## API\n',
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-20T17:05:12.000Z',
  },
);
export type TemplateAnswer = z.output<typeof templateSchema>;
export const templatePageSchema = pageOf(templateSchema);

export const newTemplateSchema = named(
  'NewTemplate',
  z
    .strictObject(content)
    .partial()
    .extend({
      name: content.name,
      markdown: z.string().optional().meta({
        description:
          'What a text starts with, usually headings with nothing below them. Without it, the template is empty',
      }),
    }),
  { name: 'Incident', markdown: '## What happened\n\n## Why\n\n## What I changed' },
);
export type NewTemplate = z.output<typeof newTemplateSchema>;

export const templateChangeSchema = named(
  'TemplateChange',
  z.strictObject(content).partial().meta({ description: 'Only what is sent changes' }),
  { name: 'System design' },
);
export type TemplateChange = z.output<typeof templateChangeSchema>;

/** `blocks` are its text, if anything was written in it yet. */
export function toTemplate(
  { version, value }: Found<'templates'>,
  blocks: string | null | undefined,
): TemplateAnswer {
  const { id, name, topicIds, order, createdAt, updatedAt } = value;
  const markdown = blocks ? blocksToMarkdown(JSON.parse(blocks) as DocBlock[]) : '';
  return {
    id,
    version,
    name,
    topicIds: [...topicIds],
    order,
    markdown,
    createdAt,
    updatedAt,
  } satisfies Complete<'templates', 'documentId'>;
}
