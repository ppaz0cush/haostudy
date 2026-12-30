import { z } from '@hono/zod-openapi';
import { edit } from '../../shared/edit';
import { withTitles } from '../../shared/same-title';
import { placed } from '../../shared/steps';
import { newTopicSchema, topicChangeSchema } from '../../topics/schema';
import { newTopic, topicChange } from '../../topics/topics';
import { PATHS, urlOf } from '../addresses';
import { defineChange } from '../tool';
import { aboutTitles, saveOne, which, withNotes } from './saving';

export const saveTopicTool = defineChange({
  name: 'save_topic',
  title: 'Save a topic',
  description:
    'Creates a topic, or changes one that exists: with `id`, only the fields that you send. A topic is an area of knowledge, such as "Databases". The user has few of them and knows them all, so only create one when he asks for it or agrees. To put concepts, questions or boards into a topic, change their `topicIds` with save_concepts, save_questions or save_board. `fundamentalConceptIds` says what to learn first in this topic. This list and the description are replaced as a whole: read the topic first (fetch), and send its `version` along.',
  effect: 'changes',
  input: z.strictObject({ ...which, ...topicChangeSchema.shape }),
  covers: ['POST /topics', 'PATCH /topics/{id}'],
  run({ editor, origin, space }, topic) {
    const names = topic.name === undefined ? [] : [topic.name];
    const { load, change } = placed('', () =>
      saveOne(
        topic,
        { fields: newTopicSchema, step: newTopic },
        { fields: topicChangeSchema, step: topicChange },
      ),
    );
    return edit(editor, {
      load: [...load, withTitles('topics', names)],
      change: (copy) => {
        const { id, version, name } = change(copy);
        return withNotes(
          { id, version, name, url: urlOf({ origin, space }, PATHS.topic(id)) },
          aboutTitles(copy, 'topics', names),
        );
      },
    });
  },
});
