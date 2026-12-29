import { transact, undoHandle } from '@/data';
import { deleteTopic, updateTopic, type Id, type Topic, type TopicPatch } from '@/domain';
import { HAS_QUESTIONS } from '@/shared/config/space';
import { toast } from '@/shared/ui/toast';

/** Changes to topics made from the interface, with their wording and undo. */
export const topicActions = {
  update(id: Id, patch: TopicPatch, label: string): void {
    // The arrow keys try one color after the other.
    const mergeKey = patch.color && `topic-color:${id}`;
    transact({ label, mergeKey }, (tx) => updateTopic(tx, id, patch));
  },

  remove(topic: Topic): void {
    transact({ label: 'Delete topic' }, (tx) => deleteTopic(tx, topic.id));
    toast({
      title: `Deleted topic “${topic.name}”`,
      description: HAS_QUESTIONS
        ? 'It is in the trash. Its concepts, questions and boards were kept.'
        : 'It is in the trash. Its concepts and boards were kept.',
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },
};
