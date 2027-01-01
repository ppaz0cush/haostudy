import { ListPlus } from 'lucide-react';
import { useEntities } from '@/data';
import {
  nearestTopics,
  onOneLine,
  TYPE_FIELD_ID,
  type ConceptDefaults,
  type Field,
  type FieldValue,
  type Id,
} from '@/domain';
import { formatDay } from '@/shared/lib/format';
import { useLive, type Live } from '@/shared/lib/live';
import { choiceEntries, choiceOf, type Choices } from '@/shared/ui/choices';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu, openPopover } from '@/shared/ui/overlays';
import { ChoicePicker } from './ChoicePicker';
import type { ConceptFact } from './facts';
import { fieldKindOf } from './field-kinds';
import { PRIORITY_CHOICES, STATUS_CHOICES } from './labels';
import { TopicPicker } from './TopicPicker';

interface DefaultOptions {
  anchor: PopupAnchor;
  /** Of the table view. */
  value: Live<ConceptDefaults>;
  onChange: (defaults: ConceptDefaults) => void;
}

const NONE: readonly Id[] = [];

const namesOf = (named: ReadonlyMap<Id, { name: string }>, ids: readonly Id[]): string =>
  ids
    .flatMap((id) => named.get(id)?.name ?? [])
    .map(onOneLine)
    .join(', ');

function inWords({ holds }: Field, value: FieldValue | undefined): string {
  if (value === undefined) return '';
  if (Array.isArray(value)) return namesOf(useEntities.getState().choices, value as readonly Id[]);
  return holds === 'date' ? formatDay(String(value)) : onOneLine(String(value));
}

/** What is undefined is taken out, as it is when it is saved. */
const withChange = (defaults: ConceptDefaults, change: ConceptDefaults): ConceptDefaults =>
  Object.fromEntries(
    Object.entries({ ...defaults, ...change }).filter(([, value]) => value !== undefined),
  );

/** One of a few fixed values, in a menu, and none of them. */
function openFixed<T>(
  anchor: PopupAnchor,
  choices: Choices<T>,
  current: T | undefined,
  onSelect: (value: T | undefined) => void,
): void {
  openMenu(anchor, [
    ...choiceEntries(choices, current, onSelect),
    { type: 'separator' },
    {
      label: 'Nothing special',
      checked: current === undefined,
      onSelect: () => onSelect(undefined),
    },
  ]);
}

function DefaultType({
  value,
  onChange,
  onDone,
}: Omit<DefaultOptions, 'anchor'> & { onDone: () => void }) {
  const { typeId } = useLive(value);
  return (
    <ChoicePicker
      fieldId={TYPE_FIELD_ID}
      value={typeId ? [typeId] : NONE}
      isMultiple={false}
      canBeEmpty
      onChange={([next]) => onChange(withChange(value.get(), { typeId: next }))}
      onDone={onDone}
    />
  );
}

const DefaultTopics = ({ value, onChange }: Omit<DefaultOptions, 'anchor'>) => (
  <TopicPicker
    value={useLive(value).topicIds ?? NONE}
    onChange={(ids) => {
      const topicIds = nearestTopics(useEntities.getState().topics, ids);
      onChange(
        withChange(value.get(), { topicIds: topicIds.length > 0 ? topicIds : undefined }),
      );
    }}
  />
);

/** What a new concept gets in this fact: how it is called now, and how he chooses it. Null for what nobody can choose. */
function defaultOf({ name, own }: ConceptFact, { anchor, value, onChange }: DefaultOptions) {
  const now = value.get();
  const set = (change: ConceptDefaults) => onChange(withChange(value.get(), change));
  if (own) {
    return {
      words: inWords(own, now.values?.[own.id]),
      choose: () =>
        fieldKindOf(own.holds)?.edit(anchor, {
          field: own,
          value: { subscribe: value.subscribe, get: () => value.get().values?.[own.id] },
          onChange: (next) => {
            const { [own.id]: _, ...others } = value.get().values ?? {};
            set({ values: next === undefined ? others : { ...others, [own.id]: next } });
          },
        }),
    };
  }
  switch (name) {
    case 'type':
      return {
        words: namesOf(useEntities.getState().choices, now.typeId ? [now.typeId] : []),
        choose: () =>
          openPopover(anchor, (close) => (
            <DefaultType value={value} onChange={onChange} onDone={close} />
          )),
      };
    case 'topics':
      return {
        words: namesOf(useEntities.getState().topics, now.topicIds ?? []),
        choose: () =>
          openPopover(anchor, () => <DefaultTopics value={value} onChange={onChange} />),
      };
    case 'status':
      return {
        words: now.status ? choiceOf(STATUS_CHOICES, now.status).label : '',
        choose: () => openFixed(anchor, STATUS_CHOICES, now.status, (status) => set({ status })),
      };
    case 'priority':
      return {
        words: now.priority ? choiceOf(PRIORITY_CHOICES, now.priority).label : '',
        choose: () =>
          openFixed(anchor, PRIORITY_CHOICES, now.priority, (priority) => set({ priority })),
      };
    default:
      return null;
  }
}

/** For the menu of a column: “New concepts get… High”. */
export function defaultEntry(fact: ConceptFact, options: DefaultOptions): MenuEntry[] {
  const found = defaultOf(fact, options);
  return found
    ? [{ label: 'New concepts get…', icon: ListPlus, hint: found.words, onSelect: found.choose }]
    : [];
}
