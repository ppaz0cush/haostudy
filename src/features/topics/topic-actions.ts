import { transact, undoHandle } from '@/data';
import { deleteTopic, updateTopic, type Id, type Topic, type TopicPatch } from '@/domain';
import { HAS_QUESTIONS, IS_NEW, IS_WIKI, TOPIC_WORDS } from '@/shared/config/space';
import { toast } from '@/shared/ui/toast';

/** Changes to topics made from the interface, with their wording and undo. */
export const topicActions = {
  update(id: Id, patch: TopicPatch, label: string): void {
    // The arrow keys try one color after the other.
    const mergeKey = patch.color && `topic-color:${id}`;
    transact({ label, mergeKey }, (tx) => updateTopic(tx, id, patch));
  },

  remove(topic: Topic): void {
    transact({ label: `Delete ${TOPIC_WORDS.one}` }, (tx) => deleteTopic(tx, topic.id));
    toast({
      title: `Deleted ${TOPIC_WORDS.one} “${topic.name}”`,
      description: IS_WIKI
        ? 'It is in the trash. Its wikis were kept.'
        : HAS_QUESTIONS
          ? 'It is in the trash. Its concepts, questions and boards were kept.'
          : `It is in the trash. Its concepts ${IS_NEW ? '' : 'and boards '}were kept.`,
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },
};
