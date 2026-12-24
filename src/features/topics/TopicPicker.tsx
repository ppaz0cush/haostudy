import { selectTopics, transact, useEntities } from '@/data';
import { COLORS, createTopic, type Id } from '@/domain';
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
  options: Pick<TopicPickerProps, 'canCreate'> = {},
): void {
  openPopover(anchor, () => <TopicPicker value={value} onChange={onChange} {...options} />);
}

function TopicPicker({ value, onChange, canCreate = true }: TopicPickerProps) {
  const chosen = useLive(value);
  const topics = useEntities(selectTopics);
  return (
    <OptionPicker
      label="Topics"
      placeholder={canCreate ? 'Find or create a topic…' : 'Find a topic…'}
      options={topics.map((topic) => ({ value: topic.id, label: topic.name, tone: topic.color }))}
      value={chosen}
      onChange={onChange}
      onCreate={
        canCreate
          ? (name) => {
              const color = COLORS[(topics.length % (COLORS.length - 1)) + 1]!;
              const topic = transact({ label: `Create topic “${name}”` }, (tx) =>
                createTopic(tx, { name, color }),
              );
              onChange([...chosen, topic.id]);
            }
          : undefined
      }
      renderEditor={(id, onDone) => (
        <TopicEditor
          topicId={id}
          backLabel="Back to all topics"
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
