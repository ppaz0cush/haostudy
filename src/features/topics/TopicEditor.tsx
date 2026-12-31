import { Trash2 } from 'lucide-react';
import { selectConceptsByTopic, selectQuestionsByTopic, useEntities } from '@/data';
import { COLORS, type Id } from '@/domain';
import { HAS_QUESTIONS, TOPIC_WORDS } from '@/shared/config/space';
import { capitalize, plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { OptionEditor } from '@/shared/ui/OptionEditor';
import { openPopover } from '@/shared/ui/overlays';
import { RadioGroup } from '@/shared/ui/RadioGroup';
import { Dot } from '@/shared/ui/Tag';
import { topicActions } from './topic-actions';

interface TopicEditorProps {
  topicId: Id;
  onDone: () => void;
  onDeleted?: () => void;
  backLabel?: string;
}

/** Renames, recolors or deletes a topic. */
export function TopicEditor({ topicId, onDone, onDeleted, backLabel }: TopicEditorProps) {
  const topic = useEntities((state) => state.topics.get(topicId));
  const concepts = useEntities(selectConceptsByTopic).get(topicId)?.length ?? 0;
  const questions = useEntities(selectQuestionsByTopic).get(topicId)?.length ?? 0;
  if (!topic) return null;

  return (
    <OptionEditor
      label="Topic name"
      name={topic.name}
      onRename={(name) => topicActions.update(topicId, { name }, `Rename ${TOPIC_WORDS.one}`)}
      onDone={onDone}
      backLabel={backLabel}
    >
      <RadioGroup
        label="Color"
        value={topic.color}
        onValueChange={(color) =>
          topicActions.update(topicId, { color }, `Change ${TOPIC_WORDS.one} color`)
        }
        options={COLORS.map((color) => ({
          value: color,
          label: <Dot tone={color} className="size-3.5" />,
          name: capitalize(color),
          title: capitalize(color),
        }))}
        className="flex justify-between px-2"
        optionClassName="flex size-6 items-center justify-center rounded-md hover:bg-hover data-checked:bg-active"
      />
      <p className="px-3 py-2 text-xs text-fg-faint">
        {plural(concepts, 'concept')}
        {HAS_QUESTIONS && `, ${plural(questions, 'question')}`}
      </p>
      <div className="border-t border-line p-1">
        <Button
          variant="ghost"
          icon={Trash2}
          onClick={() => {
            topicActions.remove(topic);
            onDeleted?.();
            onDone();
          }}
          className="w-full justify-start px-2 text-danger hover:text-danger"
        >
          Delete topic
        </Button>
      </div>
    </OptionEditor>
  );
}

export function openTopicEditor(anchor: PopupAnchor, topicId: Id): void {
  openPopover(anchor, (close) => <TopicEditor topicId={topicId} onDone={close} />);
}
