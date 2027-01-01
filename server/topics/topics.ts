import { createTopic, deleteTopic, updateTopic, type Id } from '@/domain';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { readRecord } from '../shared/read';
import { requireReferences } from '../shared/references';
import { all, refersTo, select, withIds } from '../shared/selection';
import type { RecordStep, Step } from '../shared/steps';
import { differing } from '../shared/working-copy';
import { toTopic, type NewTopic, type TopicAnswer, type TopicChange } from './schema';

export const listTopics = (db: D1Database, page: PageRequest): Promise<Page<TopicAnswer>> =>
  listPage(db, { ...page, table: 'topics', order: 't.sort_order, t.id', convert: toTopic });

export const getTopic = async (db: D1Database, id: Id): Promise<TopicAnswer> =>
  toTopic(await readRecord(db, 'topics', id));

export const newTopic = (draft: NewTopic): Step<TopicAnswer> => ({
  load: [all('topics'), withIds('concepts', draft.fundamentalConceptIds)],
  change: (copy) => {
    requireReferences(copy, 'concepts', 'body.fundamentalConceptIds', draft.fundamentalConceptIds);
    const { id } = createTopic(copy, draft);
    return toTopic(copy.found('topics', id));
  },
});

export const addTopic = (editor: Editor, draft: NewTopic): Promise<TopicAnswer> =>
  edit(editor, newTopic(draft));

export const topicChange = (id: Id, change: TopicChange): RecordStep<'topics', TopicAnswer> => ({
  table: 'topics',
  id,
  load: [withIds('concepts', change.fundamentalConceptIds)],
  change: (copy, topic) => {
    requireReferences(copy, 'concepts', 'body.fundamentalConceptIds', change.fundamentalConceptIds);
    const patch = differing(topic, change);
    if (patch) updateTopic(copy, id, patch);
    return toTopic(copy.found('topics', id));
  },
});

export const changeTopic = (editor: Editor, id: Id, change: TopicChange): Promise<TopicAnswer> =>
  editRecord(editor, topicChange(id, change));

/** Everything in the topics stays, as do the templates that name them; it only loses them. */
export const removalOfTopics = (ids: readonly Id[]): Removal => ({
  load: [
    // Those below it move up, and its concepts get the one above it.
    all('topics'),
    select('concepts', refersTo('concepts', 'topicIds', ids)),
    select('questions', refersTo('questions', 'topicIds', ids)),
    select('boards', refersTo('boards', 'topicIds', ids)),
    select('templates', refersTo('templates', 'topicIds', ids)),
  ],
  change: (copy) => ids.forEach((id) => deleteTopic(copy, id)),
});

export const removeTopic = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'topics', id, removalOfTopics([id]));
