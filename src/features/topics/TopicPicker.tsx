import { selectTopics, transact, useEntities } from '@/data';
import { COLORS, createTopic, type Id } from '@/domain';
import { useLive, type Live } from '@/shared/lib/live';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';
import type { PopupAnchor } from '@/shared/ui/menu-types';

interface TopicPickerProps {
  value: readonly Id[];
  onChange: (value: Id[]) => void;
  /** Filters only choose among existing topics. */
  canCreate?: boolean;
}

export function TopicPicker({ value, onChange, canCreate = true }: TopicPickerProps) {
  const topics = useEntities(selectTopics);
  return (
    <OptionPicker
      label="Topics"
      placeholder={canCreate ? 'Find or create a topic…' : 'Find a topic…'}
      options={topics.map((topic) => ({ value: topic.id, label: topic.name, tone: topic.color }))}
      value={value}
      onChange={onChange}
      onCreate={
        canCreate
          ? (name) => {
              const color = COLORS[(topics.length % (COLORS.length - 1)) + 1]!;
              const topic = transact({ label: `Create topic “${name}”` }, (tx) =>
                createTopic(tx, { name, color }),
              );
              onChange([...value, topic.id]);
            }
          : undefined
      }
    />
  );
}

export function openTopicPicker(
  anchor: PopupAnchor,
  value: Live<readonly Id[]>,
  onChange: (value: Id[]) => void,
  options: Pick<TopicPickerProps, 'canCreate'> = {},
): void {
  openPopover(anchor, () => <LiveTopicPicker value={value} onChange={onChange} {...options} />);
}

function LiveTopicPicker({
  value,
  ...props
}: Omit<TopicPickerProps, 'value'> & { value: Live<readonly Id[]> }) {
  return <TopicPicker value={useLive(value)} {...props} />;
}
