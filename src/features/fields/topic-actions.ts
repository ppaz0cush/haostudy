import { transact, undoHandle, useEntities } from '@/data';
import {
  createTopic,
  deleteTopic,
  moveTopic,
  onOneLine,
  updateTopic,
  type Id,
  type Topic,
} from '@/domain';
import { toast } from '@/shared/ui/toast';
import { nextColor } from './field-actions';

/** Changes to the tree of topics, with their wording and undo. */
export const topicActions = {
  create: (name: string, parentId: Id | null = null): Topic => {
    const { topics } = useEntities.getState();
    // One below another looks like a part of it until he chooses something else.
    const color = topics.get(parentId ?? '')?.color ?? nextColor(topics.size);
    return transact({ label: `Create topic “${name}”` }, (tx) =>
      createTopic(tx, { name, color, parentId }),
    );
  },

  update(id: Id, patch: Partial<Pick<Topic, 'name' | 'color'>>): void {
    transact(
      {
        label: patch.color ? 'Change color of topic' : 'Rename topic',
        // The arrow keys try one color after the other.
        mergeKey: patch.color && `topic-color:${id}`,
      },
      (tx) => updateTopic(tx, id, patch),
    );
  },

  moveTo: (id: Id, parentId: Id | null): boolean =>
    transact({ label: 'Move topic' }, (tx) => moveTopic(tx, id, parentId)),

  remove({ id, name, parentId }: Topic): void {
    const above = useEntities.getState().topics.get(parentId ?? '');
    transact({ label: `Delete topic “${name}”` }, (tx) => deleteTopic(tx, id));
    toast({
      title: `Deleted topic “${onOneLine(name)}”`,
      description: above
        ? `It is in the trash. Its concepts have “${onOneLine(above.name)}” now.`
        : 'It is in the trash. Its concepts were kept.',
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },
};
