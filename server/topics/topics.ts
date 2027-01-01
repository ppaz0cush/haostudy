import { createTopic, deleteTopic, itemsIn, moveTopic, updateTopic, type Id } from '@/domain';
import { ApiError } from '../http/errors';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { toPage, type Page, type PageRequest } from '../shared/pages';
import { read, readRecord } from '../shared/read';
import { requireReferences } from '../shared/references';
import { all, refersTo, select } from '../shared/selection';
import type { RecordStep, Step } from '../shared/steps';
import { differing } from '../shared/working-copy';
import { toTopic, type NewTopic, type TopicAnswer, type TopicChange } from './schema';

/** As the app shows the tree: each one is followed by those below it. There are never many, so all of them are read. */
export async function listTopics(
  db: D1Database,
  { limit, offset }: PageRequest,
): Promise<Page<TopicAnswer>> {
  const { topics } = await read(db, { topics: all('topics') });
  const found = new Map(topics.map((topic) => [topic.id, topic]));
  const known = new Map(topics.map(({ id, value }) => [id, value]));
  const below = (parentId: Id | null): TopicAnswer[] =>
    itemsIn(known, parentId).flatMap(({ id }) => [toTopic(found.get(id)!), ...below(id)]);
  const inOrder = below(null);
  return toPage(inOrder.slice(offset, offset + limit), inOrder.length, offset);
}

export const getTopic = async (db: D1Database, id: Id): Promise<TopicAnswer> =>
  toTopic(await readRecord(db, 'topics', id));

export const newTopic = (draft: NewTopic): Step<TopicAnswer> => ({
  load: [all('topics')],
  change: (copy) => {
    requireReferences(copy, 'topics', 'body.parentId', draft.parentId ? [draft.parentId] : []);
    // As in the app, one below another looks like a part of it until he chooses something else.
    const color = draft.color ?? copy.get('topics', draft.parentId ?? '')?.color;
    const { id } = createTopic(copy, { ...draft, ...(color && { color }) });
    return toTopic(copy.found('topics', id));
  },
});

export const addTopic = (editor: Editor, draft: NewTopic): Promise<TopicAnswer> =>
  edit(editor, newTopic(draft));

export const topicChange = (
  id: Id,
  { parentId, ...change }: TopicChange,
): RecordStep<'topics', TopicAnswer> => ({
  table: 'topics',
  id,
  load: [all('topics')],
  change: (copy) => {
    requireReferences(copy, 'topics', 'body.parentId', parentId ? [parentId] : []);
    if (parentId !== undefined && !moveTopic(copy, id, parentId)) {
      throw new ApiError(
        'inconsistent',
        `body.parentId: "${parentId}" is below this topic itself, so it cannot be above it`,
      );
    }
    // Another place in the tree gives it another order, and then the old one is a change again.
    const patch = differing(copy.get('topics', id)!, change);
    if (patch) updateTopic(copy, id, patch);
    return toTopic(copy.found('topics', id));
  },
});

export const changeTopic = (editor: Editor, id: Id, change: TopicChange): Promise<TopicAnswer> =>
  editRecord(editor, topicChange(id, change));

/** No concept is deleted: each gets the topic above, and those below move there as well. */
export const removalOfTopics = (ids: readonly Id[]): Removal => ({
  load: [all('topics'), select('concepts', refersTo('concepts', 'topicIds', ids))],
  change: (copy) => ids.forEach((id) => deleteTopic(copy, id)),
});

export const removeTopic = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'topics', id, removalOfTopics([id]));
