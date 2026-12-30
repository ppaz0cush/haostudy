import { selectTopics, transact, useEntities } from '@/data';
import { COLORS, createTopic, type Id } from '@/domain';
import { TOPIC_WORDS } from '@/shared/config/space';
import { useLive, type Live } from '@/shared/lib/live';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';
import { TopicEditor } from './TopicEditor';

interface TopicPickerProps {
  value: Live<readonly Id[]>;
  onChange: (value: Id[]) => void;
  /** Filters only choose among existing topics. */
  canCreate?: boolean;
}

/** Chooses topics. They can be created, renamed, recolored and deleted on the way. */
export function openTopicPicker(
  anchor: PopupAnchor,
  value: Live<readonly Id[]>,
  onChange: (value: Id[]) => void,
): void {
  openPopover(anchor, () => <TopicPicker value={value} onChange={onChange} />);
}

export function TopicPicker({ value, onChange, canCreate = true }: TopicPickerProps) {
  const chosen = useLive(value);
  const topics = useEntities(selectTopics);
  return (
    <OptionPicker
      label={TOPIC_WORDS.title}
      placeholder={
        canCreate ? `Find or create a ${TOPIC_WORDS.one}…` : `Find a ${TOPIC_WORDS.one}…`
      }
      options={topics.map((topic) => ({ value: topic.id, label: topic.name, tone: topic.color }))}
      value={chosen}
      onChange={onChange}
      onCreate={
        canCreate
          ? (name) => {
              const color = COLORS[(topics.length % (COLORS.length - 1)) + 1]!;
              const topic = transact({ label: `Create ${TOPIC_WORDS.one} “${name}”` }, (tx) =>
                createTopic(tx, { name, color }),
              );
              onChange([...chosen, topic.id]);
            }
          : undefined
      }
      renderEditor={(id, onDone) => (
        <TopicEditor
          topicId={id}
          backLabel={`Back to all ${TOPIC_WORDS.many}`}
          onDone={onDone}
          onDeleted={() => {
            // Deleting takes the topic off every item, but not out of a filter.
            const left = value.get();
            if (left.includes(id)) onChange(left.filter((topicId) => topicId !== id));
          }}
        />
      )}
    />
  );
}
