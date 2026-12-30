import { useEffect, useEffectEvent, useState } from 'react';
import { transact, undoHandle } from '@/data';
import type { Id } from '@/domain';
import { plural } from '@/shared/lib/format';
import { NO_GROUP, type GroupKey, type TableGrouping } from '@/shared/ui/data-table';
import { toast } from '@/shared/ui/toast';

interface Move {
  ids: readonly Id[];
  from: GroupKey;
  to: GroupKey;
  undo: ReturnType<typeof undoHandle>;
}

/** Moves cards to another column of a board, as one step to undo. */
export function useCardMoves<T extends { id: Id }>(
  rows: readonly T[],
  grouping: TableGrouping<T>,
  nameOf: (row: T | undefined, count: number) => string,
) {
  const [last, setLast] = useState<Move | null>(null);

  /** One card in its new column says it all, unless it is not there. */
  const tell = useEffectEvent(({ ids, from, to, undo }: Move) => {
    const shown = rows.filter((row) => ids.includes(row.id));
    const [row] = ids.length === 1 ? shown : [];
    const others = row && to.key === NO_GROUP ? grouping.getGroups(row) : [];
    const stays = others.filter(({ key }) => key !== NO_GROUP);
    const gone = ids.length - shown.length;
    if (ids.length === 1 && gone === 0 && stays.length === 0) return;
    const name = nameOf(row, ids.length);
    toast({
      title:
        to.key === NO_GROUP
          ? `Removed ${name} from “${from.label}”`
          : `Moved ${name} to “${to.label}”`,
      ...(gone > 0
        ? {
            description: `${gone === ids.length ? (gone === 1 ? 'It is' : 'They are') : `${gone} of them are`} not shown here any more, because of the filters or the page.`,
          }
        : stays.length > 0 && {
            description: `Still in ${stays.map(({ label }) => `“${label}”`).join(', ')}.`,
          }),
      action: { label: 'Undo', onClick: undo },
    });
  });
  useEffect(() => {
    if (last) tell(last);
  }, [last]);

  return (ids: readonly Id[], from: GroupKey, to: GroupKey): void => {
    transact({ label: `Move ${plural(ids.length, 'card')} to “${to.label}”` }, (tx) =>
      grouping.move(tx, ids, from.key, to.key),
    );
    setLast({ ids, from, to, undo: undoHandle() });
  };
}
