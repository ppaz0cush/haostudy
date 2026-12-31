import { defaultRangeExtractor, useVirtualizer, type VirtualItem } from '@tanstack/react-virtual';
import { useEffect, useEffectEvent, useMemo, useRef, type DragEvent } from 'react';
import { UI } from '../../config/ui-config';
import { cn } from '../../lib/cn';
import { usePreferences } from '../../preferences';
import { Dot } from '../Tag';
import { Card } from './Card';
import type { RowActions } from './DataTableRow';
import type { CardColumn as CardColumnModel, DataTableColumn } from './table-model';

interface CardColumnProps<T> {
  column: CardColumnModel<T>;
  /** Without a card, and there can be many such columns. */
  isNarrow: boolean;
  title: DataTableColumn<T>;
  fields: readonly DataTableColumn<T>[];
  idPrefix: string;
  activeKey: string | null;
  /** A new object each time a card has to come into view. */
  reveal: { key: string } | null;
  openId: string | null;
  selection: ReadonlySet<string>;
  draggedIds: ReadonlySet<string>;
  draggedKey: string | null;
  isTarget: boolean;
  onDragStart: (key: string) => void;
  onDragOver: (event: DragEvent) => void;
  onDrop: (event: DragEvent) => void;
  actions: RowActions<T>;
  /** Columns with the same key resume at the same scroll position. */
  scrollKey: string;
}

/** With the heights that were measured, without which the position would mean another card. */
const places = new Map<string, { offset: number; heights: VirtualItem[] }>();
const { estimatedHeight, gap, overscan } = UI.cards;

/** One column of a board. It scrolls by itself, and only has the cards that can be seen. */
export function CardColumn<T extends { id: string }>({
  column: { group, cards },
  isNarrow,
  title,
  fields,
  idPrefix,
  activeKey,
  reveal,
  openId,
  selection,
  draggedIds,
  draggedKey,
  isTarget,
  onDragStart,
  onDragOver,
  onDrop,
  actions,
  scrollKey,
}: CardColumnProps<T>) {
  // As in DataTable: the virtualizer stays the same object while its cards change.
  'use no memo';
  const compact = usePreferences((state) => state.density) === 'compact';
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const keyOf = useMemo(() => (index: number) => cards[index]?.key ?? index, [cards]);
  // They stay, however far away they are: somebody may be typing in one, and a drag ends with the element that it began with.
  const kept = cards.flatMap(({ key }, index) =>
    key === activeKey || key === draggedKey ? [index] : [],
  );
  const virtualizer = useVirtualizer({
    count: cards.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => estimatedHeight,
    gap,
    paddingStart: 2,
    paddingEnd: gap,
    overscan,
    getItemKey: keyOf,
    initialOffset: () => places.get(scrollKey)?.offset ?? 0,
    initialMeasurementsCache: places.get(scrollKey)?.heights ?? [],
    rangeExtractor: (range) =>
      [...new Set([...defaultRangeExtractor(range), ...kept])].toSorted((a, b) => a - b),
  });
  useEffect(
    () => () => {
      const offset = virtualizer.scrollOffset ?? 0;
      places.set(scrollKey, { offset, heights: virtualizer.takeSnapshot() });
    },
    [virtualizer, scrollKey],
  );

  const bringIntoView = useEffectEvent((key: string) => {
    const index = cards.findIndex((card) => card.key === key);
    if (index < 0) return;
    virtualizer.scrollToIndex(index, { align: 'auto' });
    root.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  useEffect(() => {
    if (reveal) bringIntoView(reveal.key);
  }, [reveal]);

  const startDrag = (event: DragEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    const card = target?.closest<HTMLElement>('[data-card]');
    if (!card) return event.preventDefault();
    const { left, top } = card.getBoundingClientRect();
    const { dataTransfer } = event;
    // A link in the card would be dragged by itself, and leave its address in a text it is dropped on.
    dataTransfer.clearData();
    dataTransfer.effectAllowed = 'move';
    dataTransfer.setDragImage(card, event.clientX - left, event.clientY - top);
    onDragStart(card.dataset['card']!);
  };

  return (
    <div
      ref={root}
      role="row"
      aria-label={group.label}
      onDragStart={startDrag}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={cn(
        'flex h-full shrink-0 scroll-mx-3 flex-col rounded-lg bg-panel',
        isNarrow ? 'w-40' : 'w-72',
        isTarget && 'bg-accent-soft shadow-[inset_0_0_0_1px_var(--accent)]',
      )}
    >
      <div
        role="rowheader"
        title={group.label}
        className="flex h-9 shrink-0 items-center gap-2 px-3 font-medium"
      >
        {group.tone && <Dot tone={group.tone} />}
        <span className={cn('truncate', isNarrow && 'text-fg-muted')}>{group.label}</span>
        <span className="text-xs font-normal text-fg-faint">{cards.length}</span>
      </div>
      <div
        ref={scroller}
        role="presentation"
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-1.5"
      >
        <div
          role="presentation"
          className="relative"
          style={{ height: virtualizer.getTotalSize() }}
        >
          {virtualizer.getVirtualItems().map(({ index, start }) => {
            const card = cards[index];
            if (!card) return null;
            const { key, row } = card;
            return (
              <div
                key={key}
                ref={virtualizer.measureElement}
                role="presentation"
                data-index={index}
                style={{ transform: `translateY(${start}px)` }}
                className="absolute inset-x-0 top-0"
              >
                <Card
                  id={`${idPrefix}${key}`}
                  itemKey={key}
                  row={row}
                  title={title}
                  fields={fields}
                  active={key === activeKey}
                  open={row.id === openId}
                  selected={selection.has(row.id)}
                  dragged={draggedIds.has(row.id)}
                  compact={compact}
                  actions={actions}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
