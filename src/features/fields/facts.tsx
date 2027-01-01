import {
  CalendarCheck,
  CalendarPlus,
  CircleDashed,
  Clock,
  Flag,
  NotebookPen,
  Shapes,
  Tags,
  Target,
  Waypoints,
  WholeWord,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { useEntities, useUses } from '@/data';
import {
  forgottenSince,
  isSame,
  onOneLine,
  resultOf,
  setValue,
  tableFields,
  TYPE_FIELD_ID,
  valueOf,
  type Concept,
  type Field,
  type FieldValue,
  type Id,
} from '@/domain';
import { IS_PRACTICED } from '@/shared/config/space';
import type { Live } from '@/shared/lib/live';
import { choiceEntries } from '@/shared/ui/choices';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu, openPopover } from '@/shared/ui/overlays';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { ChoiceTags, PriorityBadge, ResultBadge, StatusBadge, TopicTags } from './badges';
import { ChoicePicker } from './ChoicePicker';
import {
  applyChange,
  changeBetween,
  changeConcepts,
  changeTopics,
  shared,
} from './concept-changes';
import { openDatesEditor, openPracticedEditor } from './DatesEditor';
import { fieldKindOf } from './field-kinds';
import { PRIORITY_CHOICES, STATUS_CHOICES } from './labels';
import { openOtherNames } from './OtherNames';
import { openTextEditor } from './TextEditor';
import { TopicPicker } from './TopicPicker';
import { WrittenText } from './WrittenText';

/** Something about a concept, ready-made or a field of the user: how it looks and how it is changed, in a table and on its page. */
export interface ConceptFact {
  /** As columns, sorting and filters name it (`TableField.name`): “status”, “field:<id>”. */
  name: string;
  label: string;
  icon: LucideIcon;
  /** Of its column, in pixels, as long as the user has not chosen another one. */
  width: number;
  align?: 'end';
  /** Whether the concept has nothing in it, so that it can be left out. */
  isEmpty: (concept: Concept) => boolean;
  /** Only the value, without its name. Nothing when there is none. */
  render: (concept: Concept) => ReactNode;
  /** What the user has written in it, with line breaks. Never offer to change it for several concepts: that would replace all their texts by one. */
  text?: (concept: Concept) => string;
  /** Lets him change it, in a popup beside `anchor`. All of the concepts get what he chooses. Missing for what only the app fills in. */
  edit?: (anchor: PopupAnchor, conceptIds: readonly Id[]) => void;
  /** The app fills it in, and he can only correct it. So it is not offered where something is added. */
  isCorrection?: true;
  /** The one that the user has made. */
  own?: Field;
}

const conceptsOf = (ids: readonly Id[]): Concept[] => {
  const { concepts } = useEntities.getState();
  return ids.flatMap((id) => concepts.get(id) ?? []);
};

/** What all of these concepts have. Undefined when they differ. */
function common<T>(ids: readonly Id[], get: (concept: Concept) => T): T | undefined {
  const [first, ...others] = conceptsOf(ids).map(get);
  return others.every((other) => isSame(other, first)) ? first : undefined;
}

/** For a popup, in which the value stays the same object until it is another one. */
function liveOf<T>(read: () => T): Live<T> {
  let last = read();
  return {
    subscribe: (listener) => useEntities.subscribe(listener),
    get: () => {
      const next = read();
      if (!isSame(next, last)) last = next;
      return last;
    },
  };
}

const useConcepts = (ids: readonly Id[]): Concept[] => {
  const concepts = useEntities((state) => state.concepts);
  return ids.flatMap((id) => concepts.get(id) ?? []);
};

/** Each topic that is chosen or given up is a change of all of them. What they do not share stays. */
function TopicsOf({ ids }: { ids: readonly Id[] }) {
  const chosen = shared(useConcepts(ids).map(({ topicIds }) => topicIds));
  return (
    <TopicPicker
      value={chosen}
      onChange={(next) => changeTopics(ids, changeBetween(chosen, next))}
    />
  );
}

function TypeOf({ ids, onDone }: { ids: readonly Id[]; onDone: () => void }) {
  const chosen = shared(useConcepts(ids).map(({ typeId }) => (typeId ? [typeId] : [])));
  return (
    <ChoicePicker
      fieldId={TYPE_FIELD_ID}
      value={chosen}
      isMultiple={false}
      onChange={([typeId]) => typeId && changeConcepts(ids, 'Set type', { typeId })}
      onDone={onDone}
    />
  );
}

/** In how many drawings, links and lines it appears. Nothing is said before the server has answered, because only lines are known until then. */
function UsedIn({ id }: { id: Id }) {
  const { countOf, isComplete } = useUses();
  const count = countOf(id);
  if (!isComplete) return <span className="text-fg-faint">…</span>;
  return count > 0 ? count : <span className="text-fg-faint">–</span>;
}

const currentResult = (concept: Concept) => resultOf(concept, forgottenSince(Date.now()));

type ReadyMade = Omit<ConceptFact, 'name' | 'own'>;

const READY_MADE: Readonly<Record<string, ReadyMade>> = {
  otherNames: {
    label: 'Other names',
    icon: WholeWord,
    width: 160,
    isEmpty: ({ otherNames }) => otherNames.length === 0,
    render: ({ otherNames }) =>
      otherNames.length > 0 && <WrittenText text={otherNames.join(', ')} />,
    text: ({ otherNames }) => otherNames.join(', '),
    edit: (anchor, [id]) => id && openOtherNames(anchor, id),
  },
  type: {
    label: 'Type',
    icon: Shapes,
    width: 104,
    isEmpty: ({ typeId }) => typeId === null,
    render: ({ typeId }) =>
      typeId ? <ChoiceTags ids={[typeId]} /> : <span className="text-fg-faint">No type</span>,
    edit: (anchor, ids) => openPopover(anchor, (close) => <TypeOf ids={ids} onDone={close} />),
  },
  topics: {
    label: 'Topics',
    icon: Tags,
    width: 210,
    isEmpty: ({ topicIds }) => topicIds.length === 0,
    render: ({ topicIds }) => <TopicTags ids={topicIds} />,
    edit: (anchor, ids) => openPopover(anchor, () => <TopicsOf ids={ids} />),
  },
  status: {
    label: 'Status',
    icon: CircleDashed,
    width: 100,
    isEmpty: () => false,
    render: ({ status }) => <StatusBadge status={status} />,
    edit: (anchor, ids) =>
      openMenu(
        anchor,
        choiceEntries(
          STATUS_CHOICES,
          common(ids, ({ status }) => status),
          (status) => changeConcepts(ids, 'Set status', { status }),
        ),
      ),
  },
  priority: {
    label: 'Priority',
    icon: Flag,
    width: 98,
    isEmpty: () => false,
    render: ({ priority }) => <PriorityBadge priority={priority} />,
    edit: (anchor, ids) =>
      openMenu(
        anchor,
        choiceEntries(
          PRIORITY_CHOICES,
          common(ids, ({ priority }) => priority),
          (priority) => changeConcepts(ids, 'Set priority', { priority }),
        ),
      ),
  },
  result: {
    label: 'Last result',
    icon: Target,
    width: 100,
    isEmpty: (concept) => currentResult(concept) === 'never',
    render: (concept) => {
      const result = currentResult(concept);
      return result === 'never' ? null : <ResultBadge result={result} />;
    },
  },
  practiced: {
    label: 'Practiced',
    icon: CalendarCheck,
    width: 96,
    isEmpty: ({ practicedAt }) => practicedAt === null,
    render: ({ practicedAt }) =>
      practicedAt && <RelativeTime at={practicedAt} className="text-fg-muted" />,
    isCorrection: true,
    edit: (anchor, [id]) => id && openPracticedEditor(anchor, id),
  },
  missed: {
    label: 'Missed',
    icon: NotebookPen,
    width: 260,
    isEmpty: ({ missed }) => missed === '',
    render: ({ missed }) => missed && <WrittenText text={missed} />,
    text: ({ missed }) => missed,
    edit: (anchor, ids) =>
      openTextEditor(anchor, {
        label: 'Missed',
        placeholder: 'What did you not remember?',
        value: liveOf(() => common(ids, ({ missed }) => missed) ?? ''),
        onChange: (missed) =>
          changeConcepts(ids, 'Write what was missed', { missed }, `missed:${ids.join()}`),
      }),
  },
  usedIn: {
    label: 'Used in',
    icon: Waypoints,
    width: 78,
    align: 'end',
    isEmpty: () => false,
    render: ({ id }) => <UsedIn id={id} />,
  },
  updated: {
    label: 'Modified',
    icon: Clock,
    width: 96,
    isEmpty: () => false,
    render: ({ updatedAt }) => <RelativeTime at={updatedAt} className="text-fg-muted" />,
    isCorrection: true,
    edit: (anchor, [id]) => id && openDatesEditor(anchor, id, 'updatedAt'),
  },
  created: {
    label: 'Created',
    icon: CalendarPlus,
    width: 96,
    isEmpty: () => false,
    render: ({ createdAt }) => <RelativeTime at={createdAt} className="text-fg-muted" />,
    isCorrection: true,
    edit: (anchor, [id]) => id && openDatesEditor(anchor, id, 'createdAt'),
  },
};

const WIDTHS = { choices: 150, text: 240, number: 90, date: 110 } as const;

/** Reads the choices itself, because one of them can be renamed or deleted while the concept stays as it is. */
function OwnValue({ concept, field }: { concept: Concept; field: Field }) {
  const choices = useEntities((state) => state.choices);
  const value = valueOf(concept, field, choices);
  const Value = fieldKindOf(field.holds)?.Value;
  return value !== undefined && Value ? <Value field={field} value={value} /> : null;
}

const valueIn = (concept: Concept, field: Field): FieldValue | undefined =>
  valueOf(concept, field, useEntities.getState().choices);

function editOwn(field: Field, anchor: PopupAnchor, ids: readonly Id[]): void {
  const label = `Set ${onOneLine(field.name)}`;
  const listOf = (concept: Concept) => (valueIn(concept, field) ?? []) as readonly Id[];
  const inAll = () => shared(conceptsOf(ids).map(listOf));
  const { isMultiple } = field;
  fieldKindOf(field.holds)?.edit(anchor, {
    field,
    value: liveOf<FieldValue | undefined>(
      isMultiple ? inAll : () => common(ids, (concept) => valueIn(concept, field)),
    ),
    onChange: (value) => {
      if (!isMultiple) {
        // A long text is stored while he writes it.
        const mergeKey = field.holds === 'text' ? `${field.id}:${ids.join()}` : undefined;
        changeConcepts(ids, label, (tx) => void setValue(tx, ids, field.id, value), mergeKey);
        return;
      }
      // What only some of them have stays as it is.
      const change = changeBetween(inAll(), (value ?? []) as readonly Id[]);
      changeConcepts(ids, label, (tx) => {
        for (const concept of conceptsOf(ids)) {
          setValue(tx, [concept.id], field.id, applyChange(listOf(concept), change));
        }
      });
    },
  });
}

const factOf = (own: Field, name: string): ConceptFact => ({
  name,
  own,
  label: onOneLine(own.name),
  icon: fieldKindOf(own.holds)!.icon,
  width: WIDTHS[own.holds],
  ...(own.holds === 'number' && { align: 'end' }),
  isEmpty: (concept) => valueIn(concept, own) === undefined,
  render: (concept) => <OwnValue concept={concept} field={own} />,
  ...(own.holds === 'text' && { text: (concept) => String(valueIn(concept, own) ?? '') }),
  edit: (anchor, ids) => editOwn(own, anchor, ids),
});

/** Everything about a concept besides its name and its page, in the order in which it is offered: first what is ready-made, then the fields of the user. */
export function useFacts(): readonly ConceptFact[] {
  const fields = useEntities((state) => state.fields);
  return useMemo(
    () =>
      tableFields(fields.values(), IS_PRACTICED).flatMap(({ name, own }): ConceptFact[] => {
        // Only a later version of the app knows how to show it.
        if (own) return fieldKindOf(own.holds) ? [factOf(own, name)] : [];
        const readyMade = READY_MADE[name];
        return readyMade ? [{ name, ...readyMade }] : [];
      }),
    [fields],
  );
}
