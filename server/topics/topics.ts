import { createTopic, deleteTopic, updateTopic, type Id } from '@/domain';
import { describeDeletion, type Deletion } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { readRecord } from '../shared/read';
import { requireReferences } from '../shared/references';
import { all, refersTo, select, withIds } from '../shared/selection';
import { differing } from '../shared/working-copy';
import { toTopic, type NewTopic, type TopicAnswer, type TopicChange } from './schema';

export const listTopics = (db: D1Database, page: PageRequest): Promise<Page<TopicAnswer>> =>
  listPage(db, { ...page, table: 'topics', order: 't.sort_order, t.id', convert: toTopic });

export const getTopic = async (db: D1Database, id: Id): Promise<TopicAnswer> =>
  toTopic(await readRecord(db, 'topics', id));

export const addTopic = (editor: Editor, draft: NewTopic): Promise<TopicAnswer> =>
  edit(editor, {
    load: [all('topics'), withIds('concepts', draft.fundamentalConceptIds)],
    change: (copy) => {
      requireReferences(
        copy,
        'concepts',
        'body.fundamentalConceptIds',
        draft.fundamentalConceptIds,
      );
      const { id } = createTopic(copy, draft);
      return toTopic(copy.found('topics', id));
    },
  });

export const changeTopic = (editor: Editor, id: Id, change: TopicChange): Promise<TopicAnswer> =>
  editRecord(editor, {
    table: 'topics',
    id,
    load: [withIds('concepts', change.fundamentalConceptIds)],
    change: (copy, topic) => {
      requireReferences(
        copy,
        'concepts',
        'body.fundamentalConceptIds',
        change.fundamentalConceptIds,
      );
      const patch = differing(topic, change);
      if (patch) updateTopic(copy, id, patch);
      return toTopic(copy.found('topics', id));
    },
  });

/** Everything in the topic stays; it only loses the topic. */
export const removeTopic = (editor: Editor, id: Id): Promise<Deletion> =>
  editRecord(editor, {
    table: 'topics',
    id,
    load: [
      select('concepts', refersTo('concepts', 'topicIds', [id])),
      select('questions', refersTo('questions', 'topicIds', [id])),
      select('boards', refersTo('boards', 'topicIds', [id])),
    ],
    change: (copy) => {
      deleteTopic(copy, id);
      return describeDeletion(copy);
    },
  });
