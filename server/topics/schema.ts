import { z } from '@hono/zod-openapi';
import { COLORS } from '@/domain';
import { dates, named, pageOf, versionField } from '../http/schemas';
import type { Complete, Found } from '../shared/selection';

const content = {
  name: z.string().trim().min(1).meta({ description: 'Short, such as "Databases"' }),
  parentId: z.string().nullable().meta({
    description:
      'The topic above it, such as "Java" for "Spring". Whoever asks for that one finds this one as well. Null: none',
  }),
  color: z.enum(COLORS).meta({ description: 'How the app shows it' }),
  order: z.number().meta({
    description:
      'The place among the topics beside it, lowest first. Decimals are fine, so 2.5 puts it between 2 and 3',
  }),
};

export const topicSchema = named(
  'Topic',
  z.object({ id: z.string(), version: versionField, ...content, ...dates }).meta({
    description:
      'What concepts are about, such as "Databases". It is only a name and a color, without a text. Topics are a tree, and a concept can have several',
  }),
  {
    id: 'top_caching',
    version: '412-3f9a1c07',
    name: 'Caching',
    parentId: 'top_system_design',
    color: 'amber',
    order: 3,
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-20T17:05:12.000Z',
  },
);
export type TopicAnswer = z.output<typeof topicSchema>;

export const topicPageSchema = pageOf(topicSchema);

export const newTopicSchema = named(
  'NewTopic',
  z.strictObject(content).partial().extend({ name: content.name }),
  { name: 'Caching', parentId: 'top_system_design', color: 'amber' },
);
export type NewTopic = z.output<typeof newTopicSchema>;

export const topicChangeSchema = named(
  'TopicChange',
  newTopicSchema.partial().meta({ description: 'Only what is sent changes' }),
  { parentId: 'top_system_design' },
);
export type TopicChange = z.output<typeof topicChangeSchema>;

export const toTopic = ({ version, value }: Found<'topics'>): TopicAnswer => {
  const { id, name, parentId, color, order, createdAt, updatedAt } = value;
  return {
    id,
    version,
    name,
    parentId,
    color,
    order,
    createdAt,
    updatedAt,
  } satisfies Complete<'topics'>;
};
