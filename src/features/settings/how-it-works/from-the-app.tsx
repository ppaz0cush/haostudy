import type { ReactNode } from 'react';
import { RATINGS, STATUSES, type Priority, type Status } from '@/domain';
import { PAGE_BLOCKS } from '@/features/documents';
import { DRAWING_KINDS } from '@/features/drawings';
import { PriorityBadge, ResultBadge, StatusBadge } from '@/features/fields';
import { COMES_AGAIN } from '@/features/practice';
import { Pairs } from './parts';

/**
 * What the app knows itself: each part asks the same list that the app uses, so it is right without anybody thinking of it. What something means comes from `chapters.tsx`, and is
 * empty for what nobody has described yet.
 */

/** “knowledge graph, mindmap or Excalidraw”. Excalidraw is a name. */
export const DrawingNames = () =>
  new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(
    DRAWING_KINDS.map(({ format, label }) =>
      format === 'excalidraw' ? label : label.toLowerCase(),
    ),
  );

export const StatusMeanings = ({ meanings }: { meanings: Readonly<Record<Status, string>> }) => (
  <Pairs
    rows={STATUSES.map((status) => [
      <StatusBadge key={status} status={status} />,
      meanings[status],
    ])}
  />
);

export interface KindOfPage {
  what: ReactNode;
  priority: Priority;
  /** None when it does not matter. */
  statuses: readonly Status[];
}

/** How he sorts his pages, by both. */
export const KindsOfPage = ({ kinds }: { kinds: readonly KindOfPage[] }) => (
  <table className="w-full text-left text-base">
    <thead className="text-fg-faint">
      <tr className="border-b border-line">
        {['Page', 'Priority', 'Status'].map((name) => (
          <th key={name} scope="col" className="py-1.5 pr-5 font-normal">
            {name}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {kinds.map(({ what, priority, statuses }, row) => (
        <tr key={row} className="border-b border-line">
          <td className="py-1.5 pr-5 text-fg-muted">{what}</td>
          <td className="py-1.5 pr-5 whitespace-nowrap">
            <PriorityBadge priority={priority} />
          </td>
          <td className="py-1.5">
            {statuses.length > 0 ? (
              <span className="flex flex-wrap items-center gap-1.5">
                {statuses.map((status) => (
                  <StatusBadge key={status} status={status} />
                ))}
              </span>
            ) : (
              <span className="text-fg-faint">any</span>
            )}
          </td>
        </tr>
      ))}
    </tbody>
  </table>
);

/** When each result comes back in the order “Random”, and when it does not count any more. */
export const ComesBack = ({ forgotten }: { forgotten: readonly [string, string] }) => (
  <Pairs
    rows={[
      ...RATINGS.map(
        (rating) => [<ResultBadge key={rating} result={rating} />, COMES_AGAIN[rating]] as const,
      ),
      forgotten,
    ]}
  />
);

/** The kinds of drawing and the diagrams that are blocks, by the kind or the type of the block. */
export function Diagrams({ meanings }: { meanings: Readonly<Record<string, string>> }) {
  const kinds = [
    ...DRAWING_KINDS.map(({ format, label, icon }) => ({ id: format, label, icon })),
    ...PAGE_BLOCKS.all().filter(({ id }) => id in meanings),
  ];
  return (
    <Pairs
      rows={kinds.map(({ id, label, icon: Icon }) => [
        <span key={id} className="flex items-center gap-1.5">
          <Icon size={14} aria-hidden className="shrink-0 text-fg-faint" />
          {label}
        </span>,
        meanings[id],
      ])}
    />
  );
}
