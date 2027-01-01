import { ChevronDown, ChevronUp, Equal } from 'lucide-react';
import { useState } from 'react';
import { selectTopics, transact, useEntities } from '@/data';
import {
  choicesOf,
  createTopic,
  itemsAbove,
  nearestTopics,
  TYPE_FIELD_ID,
  type ColorName,
  type Id,
  type Priority,
  type Rating,
  type Status,
} from '@/domain';
import { choiceOf, openChoices, type Choice } from '@/shared/ui/choices';
import type { MenuItem } from '@/shared/ui/menu-types';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';
import { Tag } from '@/shared/ui/Tag';

// How the ready-made fields look and how they are chosen. Package A has this in `features/fields`, for tables as well; when it is there, this file goes.

const STATUSES: readonly Choice<Status>[] = [
  { value: 'new', label: 'new', tone: 'gray' },
  { value: 'editing', label: 'editing', tone: 'amber' },
  { value: 'learning', label: 'learning', tone: 'blue' },
  { value: 'solid', label: 'solid', tone: 'green' },
];
const PRIORITIES: readonly Choice<Priority>[] = [
  { value: 'high', label: 'high', tone: 'red' },
  { value: 'medium', label: 'medium', tone: 'amber' },
  { value: 'low', label: 'low', tone: 'gray' },
];
const RATINGS: readonly Choice<Rating>[] = [
  { value: 'no', label: 'No', tone: 'red' },
  { value: 'partly', label: 'Partly', tone: 'amber' },
  { value: 'good', label: 'Good', tone: 'green' },
];
const PRIORITY_ICONS = { high: ChevronUp, medium: Equal, low: ChevronDown } as const;

interface Choosing<T> {
  value: T;
  onChange: (value: T) => void;
}

const ChoiceTag = ({ label, tone = 'gray' }: { label: string; tone?: ColorName | undefined }) => (
  <Tag tone={tone}>{label}</Tag>
);

export const StatusTag = ({ status }: { status: Status }) => (
  <ChoiceTag {...choiceOf(STATUSES, status)} />
);
export const ResultTag = ({ rating }: { rating: Rating }) => (
  <ChoiceTag {...choiceOf(RATINGS, rating)} />
);

export function PriorityTag({ priority }: { priority: Priority }) {
  const Icon = PRIORITY_ICONS[priority];
  const { tone } = choiceOf(PRIORITIES, priority);
  return (
    <span data-tone={tone} className="inline-flex items-center gap-1">
      <Icon size={14} strokeWidth={2.5} aria-hidden className="text-tone-solid" />
      {priority}
    </span>
  );
}

export function TypeTag({ typeId }: { typeId: Id | null }) {
  const type = useEntities((state) => state.choices.get(typeId ?? ''));
  return type ? (
    <ChoiceTag label={type.name} tone={type.color} />
  ) : (
    <span className="text-fg-faint">No type</span>
  );
}

export function TopicTags({ ids }: { ids: readonly Id[] }) {
  const topics = useEntities((state) => state.topics);
  return ids.flatMap((id) => {
    const topic = topics.get(id);
    return topic ? [<ChoiceTag key={id} label={topic.name} tone={topic.color} />] : [];
  });
}

export const typeEntries = (current: Id | null, onChange: (typeId: Id) => void): MenuItem[] =>
  choicesOf(useEntities.getState().choices.values(), TYPE_FIELD_ID).map(({ id, name, color }) => ({
    label: name,
    tone: color,
    checked: id === current,
    onSelect: () => onChange(id),
  }));

export const chooseStatus = (anchor: HTMLElement, { value, onChange }: Choosing<Status>): void =>
  openChoices(anchor, STATUSES, value, onChange);
export const choosePriority = (
  anchor: HTMLElement,
  { value, onChange }: Choosing<Priority>,
): void => openChoices(anchor, PRIORITIES, value, onChange);

export const chooseTopics = (
  anchor: HTMLElement,
  { value, onChange }: Choosing<readonly Id[]>,
): void =>
  openPopover(anchor, (close) => (
    <TopicPicker initial={value} onChange={onChange} onDone={close} />
  ));

function TopicPicker({
  initial,
  onChange,
  onDone,
}: {
  initial: readonly Id[];
  onChange: (ids: readonly Id[]) => void;
  onDone: () => void;
}) {
  const topics = useEntities(selectTopics);
  const byId = useEntities((state) => state.topics);
  const [chosen, setChosen] = useState(initial);
  const choose = (ids: readonly Id[]) => {
    const nearest = nearestTopics({ get: (id) => useEntities.getState().topics.get(id) }, ids);
    setChosen(nearest);
    onChange(nearest);
  };
  return (
    <OptionPicker
      label="Topics"
      placeholder="Find a topic, or name a new one…"
      options={topics.map(({ id, name, color }) => ({
        value: id,
        label: name,
        tone: color,
        hint: itemsAbove(byId, id)
          .map((topic) => topic.name)
          .toReversed()
          .join(' › '),
      }))}
      value={chosen}
      onChange={choose}
      onCreate={(name) =>
        choose([...chosen, transact({ label: 'Add topic' }, (tx) => createTopic(tx, { name })).id])
      }
      onDone={onDone}
    />
  );
}
