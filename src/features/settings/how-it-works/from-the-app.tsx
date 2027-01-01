import { ArrowUpRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEntities } from '@/data';
import {
  choicesOf,
  operatorsFor,
  PRIORITIES,
  RATINGS,
  STATUSES,
  TABLE_PRACTICE_ORDERS,
  TYPE_FIELD_ID,
  type FieldHolds,
  type Id,
  type Status,
  type TablePracticeOrder,
} from '@/domain';
import { PAGE_BLOCKS } from '@/features/documents';
import { OFFERED_DRAWINGS } from '@/features/drawings';
import {
  ChoiceTags,
  FIELD_KINDS,
  PriorityBadge,
  ResultBadge,
  StatusBadge,
  useFacts,
} from '@/features/fields';
import { COMES_AGAIN, ORDER_LABELS } from '@/features/practice';
import { operatorName } from '@/features/tables';
import { formatShortcut, SHORTCUTS, type Shortcut } from '@/shared/shortcuts';
import { Kbd } from '@/shared/ui/Kbd';
import { Table } from './parts';

/**
 * What the app knows itself: each part asks the same list that the app uses, so it is right without anybody thinking of it. What something means comes from `chapters.tsx`, and is
 * empty for what nobody has described yet.
 */

const listed = (type: 'conjunction' | 'disjunction', names: readonly string[]): string =>
  new Intl.ListFormat('en-GB', { type }).format(names);

/** “knowledge graph, mindmap or Excalidraw”. Excalidraw is a name. */
export const DrawingNames = ({ or = false }: { or?: boolean }) =>
  listed(
    or ? 'disjunction' : 'conjunction',
    OFFERED_DRAWINGS.map(({ format, label }) =>
      format === 'excalidraw' ? label : label.toLowerCase(),
    ),
  );

const Named = ({ icon: Icon, children }: { icon: typeof ArrowUpRight; children: ReactNode }) => (
  <span className="flex items-center gap-1.5 whitespace-nowrap">
    <Icon size={14} aria-hidden className="shrink-0 text-fg-faint" />
    {children}
  </span>
);

/** A value, and what it means. */
const Meant = ({ value, meaning }: { value: ReactNode; meaning: string | undefined }) => (
  <li className="flex items-baseline gap-2">
    {value}
    {meaning && <span className="text-fg-muted">{meaning}</span>}
  </li>
);

interface ReadyMadeFieldsProps {
  meanings: Readonly<Record<string, { says: string; by: string }>>;
  types: Readonly<Record<Id, string>>;
  statuses: Readonly<Record<Status, string>>;
}

export function ReadyMadeFields({ meanings, types, statuses }: ReadyMadeFieldsProps) {
  const choices = useEntities((state) => state.choices);
  const values: Readonly<Record<string, ReactNode>> = {
    type: (
      <ul className="mt-1 space-y-0.5">
        {choicesOf(choices.values(), TYPE_FIELD_ID).map(({ id }) => (
          <Meant key={id} value={<ChoiceTags ids={[id]} />} meaning={types[id]} />
        ))}
      </ul>
    ),
    status: (
      <ul className="mt-1 space-y-0.5">
        {STATUSES.map((status) => (
          <Meant
            key={status}
            value={<StatusBadge status={status} />}
            meaning={statuses[status]}
          />
        ))}
      </ul>
    ),
    priority: (
      <span className="mt-1 flex gap-3">
        {PRIORITIES.map((priority) => (
          <PriorityBadge key={priority} priority={priority} />
        ))}
      </span>
    ),
    result: (
      <span className="mt-1 flex gap-1.5">
        {RATINGS.map((rating) => (
          <ResultBadge key={rating} result={rating} />
        ))}
      </span>
    ),
  };
  const facts = useFacts().filter(({ own }) => !own);
  return (
    <Table
      head={['Field', 'It says', 'Who fills it in']}
      rows={facts.map(({ name, label, icon }) => [
        <Named key="name" icon={icon}>
          {label}
        </Named>,
        <div key="says">
          {meanings[name]?.says}
          {values[name]}
        </div>,
        meanings[name]?.by,
      ])}
    />
  );
}

const questionsOn = (holds: FieldHolds): string =>
  operatorsFor(holds)
    .map((operator) => operatorName({ holds }, operator) + (operator === 'within' ? ' … days' : ''))
    .join(', ');

export const FieldKinds = ({ examples }: { examples: Readonly<Record<FieldHolds, string>> }) => (
  <Table
    head={['It holds', 'For example', 'In the filter you can ask']}
    rows={FIELD_KINDS.map(({ holds, label, icon }) => [
      <Named key="name" icon={icon}>
        {label}
      </Named>,
      examples[holds],
      questionsOn(holds),
    ])}
  />
);

interface BlocksProps {
  /** The ones of every text, which are in no list. */
  ready: readonly (readonly [name: string, meaning: string])[];
  /** What is said about all drawings. */
  drawings: string;
  meanings: Readonly<Record<string, string>>;
}

export const Blocks = ({ ready, drawings, meanings }: BlocksProps) => (
  <Table
    head={['Block', 'What it is']}
    rows={[
      ...ready,
      [
        <span key="name" className="flex flex-wrap gap-x-4 gap-y-1">
          {OFFERED_DRAWINGS.map(({ format, label, icon }) => (
            <Named key={format} icon={icon}>
              {label}
            </Named>
          ))}
        </span>,
        drawings,
      ],
      ...PAGE_BLOCKS.all().map(({ id, label, icon }) => [
        <Named key="name" icon={icon}>
          {label}
        </Named>,
        meanings[id],
      ]),
    ]}
  />
);

/** When each result comes again in the order “Random”. */
export const ComesAgain = () => (
  <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
    {RATINGS.map((rating) => (
      <span key={rating} className="inline-flex items-center gap-1.5">
        <ResultBadge result={rating} />
        {COMES_AGAIN[rating]}
      </span>
    ))}
  </span>
);

interface PracticeOrdersProps {
  meanings: Readonly<Record<TablePracticeOrder, { isFor: string; does: ReactNode }>>;
}

export const PracticeOrders = ({ meanings }: PracticeOrdersProps) => (
  <Table
    head={['Order', 'For', 'What it does']}
    rows={TABLE_PRACTICE_ORDERS.map((order) => [
      <span key="name" className="whitespace-nowrap">
        {ORDER_LABELS[order]}
      </span>,
      meanings[order].isFor,
      meanings[order].does,
    ])}
  />
);

export const Keys = ({ of: names }: { of: readonly (keyof typeof SHORTCUTS)[] }) => (
  <dl className="mb-3 max-w-90 text-base">
    {names.map((name) => {
      const { keys, label }: Shortcut = SHORTCUTS[name];
      return (
        <div key={name} className="flex h-6.5 items-center justify-between gap-4">
          <dt>{label}</dt>
          <dd>
            <Kbd>{formatShortcut(keys)}</Kbd>
          </dd>
        </div>
      );
    })}
  </dl>
);
