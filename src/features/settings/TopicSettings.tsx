import { ArrowDown, ArrowUp, Ellipsis, Plus, Trash2 } from 'lucide-react';
import {
  selectConceptsByTopic,
  selectQuestionsByTopic,
  selectTopics,
  transact,
  undoHandle,
  useEntities,
} from '@/data';
import { createTopic, deleteTopic, reorder, updateTopic, type Id, type Topic } from '@/domain';
import type { TopicPatch } from '@/domain';
import { plural } from '@/shared/lib/format';
import { Button, IconButton } from '@/shared/ui/Button';
import { colorEntries } from '@/shared/ui/color-menu';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { Dot } from '@/shared/ui/Tag';
import { toast } from '@/shared/ui/toast';
import { moveBy } from './move-by';
import { SettingGroup } from './SettingRow';

const update = (id: Id, patch: TopicPatch, label: string) =>
  transact({ label }, (tx) => updateTopic(tx, id, patch));

const move = (ids: readonly Id[], id: Id, by: number) =>
  transact({ label: 'Reorder topics' }, (tx) => reorder(tx, 'topics', moveBy(ids, id, by)));

function remove(topic: Topic): void {
  transact({ label: 'Delete topic' }, (tx) => deleteTopic(tx, topic.id));
  toast({
    title: `Deleted topic “${topic.name}”`,
    description: 'Its concepts, questions and boards were kept.',
    action: { label: 'Undo', onClick: undoHandle() },
  });
}

export function TopicSettings() {
  const topics = useEntities(selectTopics);
  const concepts = useEntities(selectConceptsByTopic);
  const questions = useEntities(selectQuestionsByTopic);
  const ids = topics.map(({ id }) => id);

  return (
    <SettingGroup
      title="Topics"
      description="Subjects that group concepts, questions and boards. Their order is the order in the sidebar."
    >
      <ul>
        {topics.map((topic, index) => (
          <li key={topic.id} className="flex min-h-9 items-center gap-2 border-b border-line">
            <button
              type="button"
              aria-label={`Color of ${topic.name}`}
              onClick={(event) =>
                openMenu(
                  event.currentTarget,
                  colorEntries(topic.color, (color) =>
                    update(topic.id, { color }, 'Change topic color'),
                  ),
                )
              }
              className="flex size-6 shrink-0 items-center justify-center rounded-md hover:bg-hover"
            >
              <Dot tone={topic.color} className="size-3" />
            </button>
            <div className="w-52 shrink-0 pr-1">
              <InlineEdit
                label="Topic name"
                value={topic.name}
                required
                onCommit={(name) => update(topic.id, { name }, 'Rename topic')}
                className="font-medium"
              />
            </div>
            <div className="min-w-0 flex-1 px-1">
              <InlineEdit
                label={`Description of ${topic.name}`}
                value={topic.description}
                placeholder="Description"
                onCommit={(description) =>
                  update(topic.id, { description }, 'Edit topic description')
                }
                className="text-fg-muted"
              />
            </div>
            <span className="shrink-0 text-xs text-fg-faint">
              {plural(concepts.get(topic.id)?.length ?? 0, 'concept')},{' '}
              {plural(questions.get(topic.id)?.length ?? 0, 'question')}
            </span>
            <IconButton
              icon={Ellipsis}
              size="sm"
              label={`Actions for ${topic.name}`}
              onClick={(event) =>
                openMenu(event.currentTarget, [
                  {
                    label: 'Move up',
                    icon: ArrowUp,
                    disabled: index === 0,
                    onSelect: () => move(ids, topic.id, -1),
                  },
                  {
                    label: 'Move down',
                    icon: ArrowDown,
                    disabled: index === topics.length - 1,
                    onSelect: () => move(ids, topic.id, 1),
                  },
                  { type: 'separator' },
                  {
                    label: 'Delete topic',
                    icon: Trash2,
                    danger: true,
                    onSelect: () => remove(topic),
                  },
                ])
              }
            />
          </li>
        ))}
      </ul>
      <Button
        icon={Plus}
        className="mt-3"
        onClick={() =>
          transact({ label: 'Add topic' }, (tx) => createTopic(tx, { name: 'New topic' }))
        }
      >
        Add topic
      </Button>
    </SettingGroup>
  );
}
