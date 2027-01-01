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
    'Creates a topic, or changes one that exists: with `id`, only what you send. A topic says what concepts are about, such as "Databases". Topics are a tree: with `parentId`, it is below another one, and whoever asks for that one finds what is about this one as well. When it moves, everything below it moves along. The user knows all of his topics, so only create one when he asks for it or agrees, and first look whether one fits (get_overview). To give concepts a topic, change their `topicIds` with save_concepts.',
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
        const { id, version, name, parentId } = change(copy);
        return withNotes(
          { id, version, name, parentId, url: urlOf({ origin, space }, PATHS.topic(id)) },
          aboutTitles(copy, 'topics', names),
        );
      },
    });
  },
});
