import { Columns3, Plus, Rows3, type LucideIcon } from 'lucide-react';
import { useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { boardGrouping, type Id } from '@/domain';
import { setPeekList, usePeek, type PeekTarget } from '@/navigation';
import { capitalize, plural } from '@/shared/lib/format';
import { completesSequence, keyOf } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/controls';
import {
  arrangeCards,
  arrangeRows,
  CardBoard,
  DataTable,
  type DataTableColumn,
  type DataTableHandle,
  type TableGrouping,
  useTableKeys,
} from '@/shared/ui/data-table';
import { EmptyState } from '@/shared/ui/feedback';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { SelectionBar } from '@/shared/ui/SelectionBar';
import { useCardMoves } from './use-card-moves';
import type { TableView } from './use-table-view';
import { ViewOptions } from './ViewOptions';
import { ViewTabs } from './ViewTabs';

interface TableWorkspaceProps<T extends { id: Id }, F> {
  /** What a row is. Except for boards and wikis, it is also what the side panel opens. */
  noun: PeekTarget['type'] | 'board' | 'wiki';
  icon: LucideIcon;
  view: TableView<F>;
  rows: readonly T[];
  columns: readonly DataTableColumn<T>[];
  groupings: readonly TableGrouping<T>[];
  filters: ReactNode;
  /** Replaces the filters while rows are selected. */
  renderBulkActions: (ids: readonly Id[]) => ReactNode;
  /** For the clicked row, or for the whole selection when that row is part of it. `key` belongs to the clicked one. */
  getMenu: (rows: readonly T[], anchor: PopupAnchor, key: string, clicked: T) => MenuEntry[];
  /** Shortcuts that act on the active row, by their keys in SHORTCUTS. */
  rowKeys: Record<string, (row: T, cell: (columnId: string) => HTMLElement, key: string) => void>;
  onCreate: (button: HTMLElement) => void;
  /** For rows that have no side panel, only a page. */
  onOpen?: (row: T) => void;
  /** Says that there is none in other words. */
  emptyTitle?: string | undefined;
  /** Explains what a row is, or where it comes from, while there is none. */
  emptyDescription?: string | undefined;
  /** More buttons next to "New". `orderedIds` are the visible rows from top to bottom. */
  renderActions?: (orderedIds: readonly Id[]) => ReactNode;
  /** The table is part of another page: saved views are left out. */
  embedded?: boolean;
}

const NONE: ReadonlySet<string> = new Set();

const DISPLAYS = [
  { value: 'table', label: <Rows3 size={14} />, name: 'Table', title: 'Table' },
  {
    value: 'board',
    label: <Columns3 size={14} />,
    name: 'Cards in columns',
    title: 'Board: cards in columns',
  },
] as const;

/**
 * A complete table page: saved views, filters, bulk actions, grouping and the side panel. The rows are a table, or cards on a board.
 * Features supply their columns, filters and actions.
 */
export function TableWorkspace<T extends { id: Id }, F>({
  noun,
  icon,
  view,
  rows,
  columns,
  groupings,
  filters,
  renderBulkActions,
  getMenu,
  rowKeys,
  onCreate,
  onOpen,
  emptyTitle,
  emptyDescription,
  renderActions,
  embedded,
}: TableWorkspaceProps<T, F>) {
  const { target, open } = usePeek();
  const [selection, setSelection] = useState(NONE);
  const [collapsed, setCollapsed] = useState(NONE);
  const table = useRef<DataTableHandle>(null);
  const goToTable = useTableKeys(table, !embedded);
  const { layout, setLayout, isFiltered, clearFilter } = view;
  // By hand, because React Compiler would sort again with every row that is selected.
  const grouping = groupings.find(({ id }) => id === boardGrouping(view.scope, layout))!;
  const isBoard = layout.display === 'board';
  const asRows = useMemo(
    () => (isBoard ? null : arrangeRows(rows, columns, layout, groupings, collapsed)),
    [isBoard, rows, columns, layout, groupings, collapsed],
  );
  const asCards = useMemo(
    () => (isBoard ? arrangeCards(rows, columns, layout, grouping) : null),
    [isBoard, rows, columns, layout, grouping],
  );
  const orderedIds = (asRows ?? asCards)!.orderedIds;
  const moveCards = useCardMoves(rows, grouping, (row, count) =>
    row && columns[0]?.text ? `“${columns[0].text(row)}”` : plural(count, noun),
  );
  const byId = new Map(rows.map((row) => [row.id, row]));
  /** From top to bottom, and then those in collapsed groups. */
  const selected = [...new Set([...orderedIds, ...byId.keys()])].filter((id) => selection.has(id));

  /** Lets the side panel step through the rows in their visible order. */
  const rememberOrder = () => {
    if (noun !== 'board' && noun !== 'wiki') setPeekList(noun, orderedIds);
  };

  const createButton = (
    <Button
      size="sm"
      variant="primary"
      icon={Plus}
      onClick={(event) => onCreate(event.currentTarget)}
    >
      {/* Next to a wide side panel only the icon fits. */}
      <span className="@max-xl:sr-only">New {noun}</span>
    </Button>
  );
  const toolbar = (
    <>
      <Segmented
        label="Show as"
        value={layout.display}
        options={DISPLAYS}
        onValueChange={(display) => setLayout({ display })}
      />
      <ViewOptions
        columns={columns}
        groupings={groupings}
        layout={view.liveLayout}
        scope={view.scope}
        onLayoutChange={setLayout}
      />
      {renderActions?.(orderedIds)}
      {createButton}
    </>
  );

  /** What a table and a board have in common. */
  const shared: Omit<
    ComponentProps<typeof DataTable<T>>,
    'rows' | 'onLayoutChange' | 'onToggleGroup' | 'scrollKey'
  > = {
    ref: table,
    label: `${capitalize(noun)}s`,
    columns,
    layout,
    openId: target?.type === noun ? target.id : null,
    onOpen: (row) => {
      rememberOrder();
      if (noun === 'board' || noun === 'wiki') onOpen?.(row);
      else open({ type: noun, id: row.id });
    },
    selection,
    onSelectionChange: setSelection,
    getMenu: (row, anchor, key) =>
      getMenu(
        selection.has(row.id) ? selected.flatMap((id) => byId.get(id) ?? []) : [row],
        anchor,
        key,
        row,
      ),
    onRowKey: (event, row, cell, key) => {
      if (completesSequence(event.nativeEvent)) return;
      const action = rowKeys[keyOf(event.nativeEvent)];
      if (!action) return;
      event.preventDefault();
      action(row, cell, key);
    },
    empty: (
      <EmptyState
        icon={icon}
        title={isFiltered ? `No ${noun} matches these filters` : (emptyTitle ?? `No ${noun}s yet`)}
        description={isFiltered ? undefined : emptyDescription}
        action={isFiltered ? <Button onClick={clearFilter}>Clear filters</Button> : createButton}
        className="py-20"
      />
    ),
  };

  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      {!embedded && <ViewTabs view={view} actions={toolbar} />}
      {selected.length > 0 ? (
        <SelectionBar label={plural(selected.length, noun)} onClear={() => setSelection(NONE)}>
          {renderBulkActions(selected)}
        </SelectionBar>
      ) : (
        <div className="flex shrink-0 items-start gap-3 px-3 py-2">
          <div
            role="group"
            aria-label="Filters"
            className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5"
            onKeyDown={goToTable}
          >
            {filters}
            {isFiltered && (
              <Button size="sm" variant="ghost" onClick={clearFilter}>
                Clear filters
              </Button>
            )}
          </div>
          <div className="flex h-7 shrink-0 items-center gap-1.5">
            {/* Not next to the tabs, which would move whenever the number changes. */}
            <span className="text-xs whitespace-nowrap text-fg-faint @max-2xl:hidden">
              {plural(rows.length, noun)}
            </span>
            {embedded && toolbar}
          </div>
        </div>
      )}
      {/* Links in cells open the panel themselves, so note the order before they do. */}
      <div className="contents" onClickCapture={rememberOrder}>
        {asCards ? (
          <CardBoard<T>
            {...shared}
            cards={asCards}
            grouping={grouping}
            onMove={moveCards}
            scrollKey={`${view.name}:board`}
          />
        ) : (
          <DataTable<T>
            {...shared}
            rows={asRows!}
            onLayoutChange={setLayout}
            onToggleGroup={(key) =>
              setCollapsed((current) => {
                const next = new Set(current);
                if (!next.delete(key)) next.add(key);
                return next;
              })
            }
            scrollKey={view.name}
          />
        )}
      </div>
    </div>
  );
}
