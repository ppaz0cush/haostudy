import { ArrowDown, ArrowUp, CornerDownRight, FolderTree, Plus, Trash2 } from 'lucide-react';
import { transact, useEntities } from '@/data';
import { canBeIn, itemsIn, moveBy, reorder, withAllBelow, type Id, type Topic } from '@/domain';
import { topicActions } from '@/features/fields';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';
import { SettingGroup } from '@/shared/ui/SettingRow';
import { NamedRow } from './NamedRow';

interface Listed {
  topic: Topic;
  level: number;
  /** The ones beside it, itself included, in their order. */
  siblings: readonly Id[];
}

/** Each topic, followed by those below it. */
function listTopics(
  topics: ReadonlyMap<Id, Topic>,
  parentId: Id | null = null,
  level = 0,
): Listed[] {
  const here = itemsIn(topics, parentId);
  const siblings = here.map(({ id }) => id);
  return here.flatMap((topic) => [
    { topic, level, siblings },
    ...listTopics(topics, topic.id, level + 1),
  ]);
}

const move = (siblings: readonly Id[], id: Id, by: number) =>
  transact({ label: 'Reorder topics' }, (tx) => reorder(tx, 'topics', moveBy(siblings, id, by)));

const FIRST_LEVEL = 'first-level';

/** Where a topic can go: everywhere but into itself. */
function NewPlace({ topic, onDone }: { topic: Topic; onDone: () => void }) {
  const topics = useEntities((state) => state.topics);
  return (
    <OptionPicker
      label="Move into"
      placeholder="Move into…"
      multiple={false}
      onDone={onDone}
      value={[topic.parentId ?? FIRST_LEVEL]}
      onChange={([to]) => topicActions.moveTo(topic.id, !to || to === FIRST_LEVEL ? null : to)}
      options={[
        { value: FIRST_LEVEL, label: 'No other topic', level: 0 },
        ...listTopics(topics)
          .filter((one) => canBeIn(topics, topic.id, one.topic.id))
          .map(({ topic: { id, name, color }, level }) => ({
            value: id,
            label: name,
            tone: color,
            level,
          })),
      ]}
    />
  );
}

/** The topics of Tech and Life, which are a tree. */
export function TopicTreeSettings() {
  const topics = useEntities((state) => state.topics);
  const concepts = useEntities((state) => state.concepts);
  const countOf = (id: Id) => {
    const whole = withAllBelow(topics.values(), [id]);
    return [...concepts.values()].filter(({ topicIds }) => topicIds.some((one) => whole.has(one)))
      .length;
  };
  return (
    <SettingGroup
      title="Topics"
      description="What your concepts are about. A topic can have others below it, and whoever filters by it finds those as well."
    >
      <ul>
        {listTopics(topics).map(({ topic, level, siblings }) => (
          <NamedRow
            key={topic.id}
            kind="topic"
            name={topic.name}
            onRename={(name) => topicActions.update(topic.id, { name })}
            color={topic.color}
            onColor={(color) => topicActions.update(topic.id, { color })}
            level={level}
            menu={(button) => [
              {
                label: 'Add a topic below it',
                icon: CornerDownRight,
                onSelect: () => topicActions.create('New topic', topic.id),
              },
              {
                label: 'Move into…',
                icon: FolderTree,
                onSelect: () =>
                  openPopover(button, (close) => <NewPlace topic={topic} onDone={close} />),
              },
              {
                label: 'Move up',
                icon: ArrowUp,
                disabled: siblings[0] === topic.id,
                onSelect: () => move(siblings, topic.id, -1),
              },
              {
                label: 'Move down',
                icon: ArrowDown,
                disabled: siblings.at(-1) === topic.id,
                onSelect: () => move(siblings, topic.id, 1),
              },
              { type: 'separator' },
              {
                label: 'Delete topic',
                icon: Trash2,
                danger: true,
                onSelect: () => topicActions.remove(topic),
              },
            ]}
          >
            {plural(countOf(topic.id), 'concept')}
          </NamedRow>
        ))}
      </ul>
      <Button icon={Plus} className="mt-3" onClick={() => topicActions.create('New topic')}>
        Add topic
      </Button>
    </SettingGroup>
  );
}
