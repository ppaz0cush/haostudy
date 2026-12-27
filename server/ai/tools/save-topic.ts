import { z } from '@hono/zod-openapi';
import { edit } from '../../shared/edit';
import { placed } from '../../shared/steps';
import { newTopicSchema, topicChangeSchema } from '../../topics/schema';
import { newTopic, topicChange } from '../../topics/topics';
import { addressOf } from '../addresses';
import { defineChange } from '../tool';
import { saveOne, which } from './saving';

export const saveTopicTool = defineChange({
  name: 'save_topic',
  title: 'Save a topic',
  description:
    'Creates a topic, or changes one that exists: with `id`, only the fields that you send. A topic is an area of knowledge, such as "Databases". The user has few of them and knows them all, so only create one when he asks for it or agrees. To put concepts, questions or boards into a topic, change their `topicIds` with save_concepts, save_questions or save_board. `fundamentalConceptIds` says what to learn first in this topic, and is replaced as a whole.',
  effect: 'changes',
  input: z.strictObject({ ...which, ...topicChangeSchema.shape }),
  covers: ['POST /topics', 'PATCH /topics/{id}'],
  run({ editor, origin }, topic) {
    const { load, change } = placed('', () =>
      saveOne(
        topic,
        { fields: newTopicSchema, step: newTopic },
        { fields: topicChangeSchema, step: topicChange },
      ),
    );
    return edit(editor, {
      load,
      change: (copy) => {
        const { id, version, name } = change(copy);
        return { id, version, name, url: addressOf(origin, 'topic', id) };
      },
    });
  },
});
