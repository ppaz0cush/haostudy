import { ArrowLeft, CornerDownRight, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { selectConceptsByTopic, useEntities } from '@/data';
import { itemsAbove, itemsIn, onOneLine, withAllBelow, type Id, type Topic } from '@/domain';
import { plural } from '@/shared/lib/format';
import { Button, IconButton } from '@/shared/ui/Button';
import { OptionEditor } from '@/shared/ui/OptionEditor';
import { OptionPicker, type Option } from '@/shared/ui/OptionPicker';
import { ColorChoice } from './ColorChoice';
import { topicActions } from './topic-actions';

/** “Databases / Redis”, what is above a topic. Empty on the first level. */
const pathOf = (topics: ReadonlyMap<Id, Topic>, id: Id): string =>
  itemsAbove(topics, id)
    .map(({ name }) => onOneLine(name))
    .toReversed()
    .join(' / ');

/** The tree from top to bottom, without what is in `left`. */
export function treeOf(
  topics: ReadonlyMap<Id, Topic>,
  left: ReadonlySet<Id> = new Set(),
): Option[] {
  const seen = new Set(left);
  const below = (parentId: Id | null, level: number): Option[] =>
    itemsIn(topics, parentId).flatMap(({ id, name, color }) => {
      // Two computers can have put two topics into each other.
      if (seen.has(id)) return [];
      seen.add(id);
      return [
        { value: id, label: name, tone: color, hint: pathOf(topics, id), level },
        ...below(id, level + 1),
      ];
    });
  return below(null, 0);
}

interface TopicPickerProps {
  value: readonly Id[];
  onChange: (value: Id[]) => void;
  /** Filters only choose among existing topics. */
  canCreate?: boolean;
}

/** Chooses topics from their tree. They are made, renamed, recolored, moved and deleted on the way. */
export function TopicPicker({ value, onChange, canCreate = true }: TopicPickerProps) {
  const topics = useEntities((state) => state.topics);
  return (
    <OptionPicker
      label="Topics"
      placeholder={canCreate ? 'Find or create a topic…' : 'Find a topic…'}
      options={treeOf(topics)}
      value={value}
      onChange={onChange}
      onCreate={
        canCreate ? (name) => onChange([...value, topicActions.create(name).id]) : undefined
      }
      renderEditor={(id, onDone) => (
        <TopicEditor
          topicId={id}
          onDone={onDone}
          onCreated={canCreate ? (topic) => onChange([...value, topic.id]) : undefined}
        />
      )}
    />
  );
}

interface TopicEditorProps {
  topicId: Id;
  onDone: () => void;
  /** With it, a new one can be made below this topic. */
  onCreated?: ((topic: Topic) => void) | undefined;
}

/** Renames, recolors, moves or deletes a topic, or makes another one below it. */
function TopicEditor({ topicId, onDone, onCreated }: TopicEditorProps) {
  const topic = useEntities((state) => state.topics.get(topicId));
  const count = useEntities(selectConceptsByTopic).get(topicId)?.length ?? 0;
  const [page, setPage] = useState<'topic' | 'new' | 'move'>('topic');
  if (!topic) return null;
  const back = () => setPage('topic');

  if (page === 'move') return <ParentPicker topic={topic} onBack={back} />;
  if (page === 'new') {
    return (
      <OptionEditor
        key="new"
        label={`New topic below ${onOneLine(topic.name)}`}
        name=""
        onRename={(name) => onCreated?.(topicActions.create(name, topicId))}
        onDone={onDone}
        backLabel={`Back to ${onOneLine(topic.name)}`}
      />
    );
  }
  return (
    <OptionEditor
      key="topic"
      label="Topic name"
      name={topic.name}
      onRename={(name) => topicActions.update(topicId, { name })}
      onDone={onDone}
      backLabel="Back to all topics"
    >
      <ColorChoice
        value={topic.color}
        onChange={(color) => topicActions.update(topicId, { color })}
      />
      <div className="flex flex-col border-t border-line p-1">
        {onCreated && (
          <Button
            variant="ghost"
            icon={Plus}
            onClick={() => setPage('new')}
            className="justify-start px-2"
          >
            New topic below it
          </Button>
        )}
        <Button
          variant="ghost"
          icon={CornerDownRight}
          onClick={() => setPage('move')}
          className="justify-start px-2"
        >
          Move below another…
        </Button>
        <Button
          variant="ghost"
          icon={Trash2}
          onClick={() => {
            topicActions.remove(topic);
            onDone();
          }}
          className="justify-start px-2 text-danger hover:text-danger"
        >
          Delete topic
        </Button>
      </div>
      <p className="border-t border-line px-3 py-2 text-xs text-fg-faint">
        {plural(count, 'concept')} directly in it
      </p>
    </OptionEditor>
  );
}

const TOP = 'top';

/** Chooses the topic above another one. What is below it cannot be, and goes along. */
function ParentPicker({
  topic: { id, name, parentId },
  onBack,
}: {
  topic: Topic;
  onBack: () => void;
}) {
  const topics = useEntities((state) => state.topics);
  return (
    <div>
      <div className="flex items-center gap-1 px-1.5 pt-1.5 text-xs text-fg-muted">
        <IconButton icon={ArrowLeft} size="sm" label="Back" onClick={onBack} />
        <span className="truncate">Move “{onOneLine(name)}” below</span>
      </div>
      <OptionPicker
        label="Topic above it"
        placeholder="Find a topic…"
        multiple={false}
        options={[
          { value: TOP, label: 'Nothing: to the first level', level: 0 },
          ...treeOf(topics, withAllBelow(topics.values(), [id])),
        ]}
        value={[parentId ?? TOP]}
        onChange={([next]) => topicActions.moveTo(id, !next || next === TOP ? null : next)}
        onDone={onBack}
      />
    </div>
  );
}
