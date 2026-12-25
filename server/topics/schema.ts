import { z } from '@hono/zod-openapi';
import { COLORS, type Topic } from '@/domain';
import { dates, idList, named, pageOf, versionField } from '../http/schemas';
import type { Complete, Found } from '../shared/selection';

const content = {
  name: z.string().trim().min(1).meta({ description: 'Short, such as "Databases"' }),
  description: z.string().meta({ description: 'Plain text; may be empty' }),
  color: z.enum(COLORS).meta({
    description: 'How the topic and, unless they have their own color, its concepts on boards look',
  }),
  fundamentalConceptIds: idList.meta({
    description: 'The concepts to start with in this topic, in the order in which to learn them',
  }),
  order: z.number().meta({
    description:
      'The place in the list of topics, lowest first. Decimals are fine, so 2.5 puts it between 2 and 3',
  }),
};

export const topicSchema = named(
  'Topic',
  z.object({ id: z.string(), version: versionField, ...content, ...dates }).meta({
    description:
      'An area of knowledge, such as "Databases". Concepts, questions and boards can belong to any number of topics',
  }),
  {
    id: 'top_caching',
    version: '412-3f9a1c07',
    name: 'Caching',
    description: 'Keeping copies of data where they are read faster',
    color: 'amber',
    fundamentalConceptIds: ['cpt_cache'],
    order: 3,
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-20T17:05:12.000Z',
  },
);
export type TopicAnswer = z.output<typeof topicSchema>;

export const topicPageSchema = pageOf(topicSchema);

export const newTopicSchema = named(
  'NewTopic',
  z.strictObject({
    name: content.name,
    description: content.description.optional(),
    color: content.color.optional(),
    fundamentalConceptIds: content.fundamentalConceptIds.optional(),
    order: content.order.optional(),
  }),
  {
    name: 'Caching',
    description: 'Keeping copies of data where they are read faster',
    color: 'amber',
  },
);
export type NewTopic = z.output<typeof newTopicSchema>;

export const topicChangeSchema = named(
  'TopicChange',
  newTopicSchema.partial().meta({ description: 'Only what is sent changes' }),
  { fundamentalConceptIds: ['cpt_cache', 'cpt_cache_aside'] },
);
export type TopicChange = z.output<typeof topicChangeSchema>;

export const toTopic = ({ version, value }: Found<'topics'>): TopicAnswer => {
  const { id, name, description, color, fundamentalConceptIds, order }: Topic = value;
  const { createdAt, updatedAt } = value;
  return {
    id,
    version,
    name,
    description,
    color,
    fundamentalConceptIds: [...fundamentalConceptIds],
    order,
    createdAt,
    updatedAt,
  } satisfies Complete<'topics'>;
};
