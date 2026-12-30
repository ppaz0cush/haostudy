import {
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import type { TableLayout } from '@/domain';
import { CardColumn } from './CardColumn';
import type { DataTableHandle } from './DataTable';
import {
  visibleColumns,
  type ArrangedCards,
  type DataTableColumn,
  type GroupKey,
  type TableGrouping,
} from './table-model';
import { useRowControl, type RowControlProps } from './use-row-control';

interface CardBoardProps<T extends { id: string }> extends RowControlProps<T> {
  ref?: Ref<DataTableHandle>;
  label: string;
  cards: ArrangedCards<T>;
  /** What a card shows of a row, as chosen in the layout. */
  columns: readonly DataTableColumn<T>[];
  layout: TableLayout;
  grouping: TableGrouping<T>;
  /** The row shown in the side panel. */
  openId?: string | null;
  /** Cards were dropped on another column. */
  onMove: (ids: readonly string[], from: GroupKey, to: GroupKey) => void;
  /** Boards with the same key resume at the same place. */
  scrollKey: string;
  empty: ReactNode;
}

interface Drag {
  key: string;
  ids: ReadonlySet<string>;
  from: GroupKey;
  /** The key of the column under the pointer. */
  over: string | null;
}

const NOTHING: ReadonlySet<string> = new Set();
const scrollPositions = new Map<string, number>();

/** The rows of a table as cards, in a column for each group. Dragging a card changes what the columns stand for. */
export function CardBoard<T extends { id: string }>({
  ref,
  label,
  cards: { columns: cardColumns, orderedIds },
  columns: allColumns,
  layout,
  grouping,
  openId = null,
  onMove,
  scrollKey,
  empty,
  ...rowControl
}: CardBoardProps<T>) {
  const { selection } = rowControl;
  const idPrefix = useId();
  const root = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState<{ key: string; id: string } | null>(null);
  const [reveal, setReveal] = useState<{ key: string } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [title, fields] = useMemo(() => {
    const [first, ...others] = visibleColumns(allColumns, layout).toSorted(
      (a, b) => Number(a.hideable !== false) - Number(b.hideable !== false),
    );
    // The column says it already. A card can have several topics or pages, so those stay.
    return [first!, others.filter(({ id }) => id !== grouping.id)];
  }, [allColumns, layout, grouping.id]);

  const find = (matches: (card: { key: string; row: T }) => boolean) => {
    for (let column = 0; column < cardColumns.length; column += 1) {
      const { cards } = cardColumns[column]!;
      const index = cards.findIndex(matches);
      if (index >= 0) return { column, index, ...cards[index]! };
    }
    return null;
  };
  // A card that has changed its column is still the active one.
  const active =
    chosen && (find(({ key }) => key === chosen.key) ?? find(({ row }) => row.id === chosen.id));
  /** Where the active card was last, for the keys after it has disappeared. */
  const place = useRef({ column: 0, index: 0 });
  useLayoutEffect(() => {
    if (active) place.current = { column: active.column, index: active.index };
  });

  const activate = (key: string, row: T) => setChosen({ key, id: row.id });
  const goTo = (card: { key: string; row: T }) => {
    activate(card.key, card.row);
    setReveal({ key: card.key });
  };

  // Follows a card into another column, and the side panel when it steps to another item.
  const [seenOpenId, setSeenOpenId] = useState<string | null>(null);
  if (openId !== seenOpenId) {
    setSeenOpenId(openId);
    const card = openId && active?.row.id !== openId ? find(({ row }) => row.id === openId) : null;
    if (card) goTo(card);
  } else if (active && active.key !== chosen?.key) {
    goTo(active);
  }

  useLayoutEffect(() => {
    root.current?.scrollTo?.({ left: scrollPositions.get(scrollKey) ?? 0 });
  }, [scrollKey]);

  const elementOf = (key: string) => document.getElementById(`${idPrefix}${key}`);
  const focus = () => root.current?.focus({ preventScroll: true });
  const control = useRowControl<T>({
    ...rowControl,
    orderedIds,
    activate,
    focus,
    cellOf: (key, columnId) => {
      const card = elementOf(key);
      return (
        (columnId && card?.querySelector<HTMLElement>(`[data-column="${columnId}"]`)) ||
        card ||
        root.current!
      );
    },
  });

  /** The card in this place of a column, or the last one there. */
  const cardAt = (column: number, index: number) => {
    const cards = cardColumns[column]?.cards ?? [];
    return cards[Math.max(0, Math.min(index, cards.length - 1))];
  };
  /** The next column that has cards. */
  const columnFrom = (column: number, step: 1 | -1) => {
    let next = column;
    while (cardColumns[next]?.cards.length === 0) next += step;
    return next;
  };
  const targetOf = (key: string) => {
    const { column, index } = active ?? place.current;
    const page = () => {
      const card = active && elementOf(active.key);
      const room = card?.closest('[role=row]')?.clientHeight ?? 0;
      return Math.max(1, Math.floor(room / Math.max(1, card?.offsetHeight ?? 1)) - 1);
    };
    switch (key) {
      case 'ArrowDown':
        return cardAt(column, active ? index + 1 : index) ?? cardAt(columnFrom(0, 1), 0);
      case 'ArrowUp':
        return cardAt(column, index - 1) ?? cardAt(columnFrom(0, 1), 0);
      case 'ArrowRight':
        return cardAt(columnFrom(column + 1, 1), index);
      case 'ArrowLeft':
        return cardAt(columnFrom(column - 1, -1), index);
      case 'PageDown':
        return cardAt(column, index + page());
      case 'PageUp':
        return cardAt(column, index - page());
      case 'Home':
        return cardAt(column, 0);
      case 'End':
        return cardAt(column, Number.MAX_SAFE_INTEGER);
      default:
        return undefined;
    }
  };
  const go = (key: string, extend = false) => {
    const target = targetOf(key);
    if (!target) return;
    if (extend) control.extendTo(active?.row, target.row);
    goTo(target);
  };
  useImperativeHandle(ref, () => ({
    focusFirst: () => {
      focus();
      const first = cardAt(columnFrom(0, 1), 0);
      if (first) goTo(first);
    },
    focusNext: () => {
      focus();
      go('ArrowDown');
    },
  }));

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    if (/^(Arrow|Page)|^(Home|End)$/.test(event.key) && !event.altKey) {
      event.preventDefault();
      go(event.key, event.shiftKey);
    } else {
      control.onKey(event, active);
    }
  };

  const startDrag = (key: string, column: ArrangedCards<T>['columns'][number]) => {
    const card = column.cards.find((candidate) => candidate.key === key);
    if (!card) return;
    // Of several cards, only those are moved from here that are here.
    const movable = grouping.isLink ? column.cards.map(({ row }) => row.id) : orderedIds;
    const ids = selection.has(card.row.id)
      ? movable.filter((id) => selection.has(id))
      : [card.row.id];
    setDrag({ key, ids: new Set(ids), from: column.group, over: null });
  };
  const dragOver = (event: DragEvent, { key }: GroupKey) => {
    if (!drag) return;
    event.preventDefault();
    if (drag.over !== key) setDrag({ ...drag, over: key });
  };
  const drop = (event: DragEvent, to: GroupKey) => {
    if (!drag) return;
    event.preventDefault();
    setDrag(null);
    if (to.key === drag.from.key) return;
    const card = find(({ key }) => key === drag.key);
    onMove([...drag.ids], drag.from, to);
    if (!card) return;
    setChosen({ key: `${to.key}:${card.row.id}`, id: card.row.id });
    setReveal({ key: `${to.key}:${card.row.id}` });
  };

  return (
    <div
      ref={root}
      role="grid"
      tabIndex={0}
      aria-label={label}
      aria-multiselectable
      aria-activedescendant={active ? `${idPrefix}${active.key}` : undefined}
      onKeyDown={onKeyDown}
      onScroll={({ target, currentTarget }) => {
        if (target === currentTarget) scrollPositions.set(scrollKey, currentTarget.scrollLeft);
      }}
      onDragEnd={() => setDrag(null)}
      onDragLeave={(event) => {
        const next = event.relatedTarget;
        if (drag?.over && !(next instanceof Node && event.currentTarget.contains(next))) {
          setDrag({ ...drag, over: null });
        }
      }}
      className="min-h-0 flex-1 overflow-x-auto overflow-y-hidden outline-none focus-visible:shadow-[inset_0_1px_0_var(--accent)]"
    >
      {orderedIds.length === 0 ? (
        empty
      ) : (
        <div role="presentation" className="flex h-full w-max gap-2.5 px-3 pt-1 pb-3">
          {cardColumns.map((column) => (
            <CardColumn
              key={column.group.key}
              column={column}
              isNarrow={Boolean(grouping.isLink) && column.cards.length === 0}
              title={title}
              fields={fields}
              idPrefix={idPrefix}
              activeKey={active?.key ?? null}
              reveal={reveal}
              openId={openId}
              selection={selection}
              draggedIds={drag?.ids ?? NOTHING}
              draggedKey={drag?.key ?? null}
              isTarget={drag?.over === column.group.key && drag.from.key !== column.group.key}
              onDragStart={(key) => startDrag(key, column)}
              onDragOver={(event) => dragOver(event, column.group)}
              onDrop={(event) => drop(event, column.group)}
              actions={control.actions}
              scrollKey={`${scrollKey}:${grouping.id}:${column.group.key}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
