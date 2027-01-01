import { FileText, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Concept, Id, TableLayout } from '@/domain';
import { nameOf } from '@/features/concepts';
import { changeConcepts, fieldMenu, useFacts, type ConceptFact } from '@/features/fields';
import { openConcept, PeekLink, usePeek } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { completesSequence, keyOf, SHORTCUTS } from '@/shared/shortcuts';
import { IconButton } from '@/shared/ui/Button';
import {
  CELL_TEXT,
  DataTable,
  type ArrangedRows,
  type DataTableColumn,
} from '@/shared/ui/data-table';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMoreColumns } from '../ColumnsButton';
import { setColumns, shownColumns, TITLE } from '../columns';
import { rowMenu } from '../concept-menu';
import type { LayoutProps } from '../layouts';
import { NewRow } from './NewRow';

/** The rows come sorted, so a column only has to say that it can be sorted by. */
const SORTED_ALREADY = () => 0;
/** For these, the newest and the most are what one looks for first. */
const DESCENDING_FIRST = ['practiced', 'usedIn', 'updated', 'created'];

/** Keys for the active row, and what they change. */
const KEYS: Readonly<Record<string, string>> = {
  [SHORTCUTS.tableStatus.keys]: 'status',
  [SHORTCUTS.tablePriority.keys]: 'priority',
  [SHORTCUTS.tableTopics.keys]: 'topics',
};

const titleColumn = (renamedId: Id | null, onRenamed: () => void): DataTableColumn<Concept> => ({
  id: TITLE,
  header: 'Name',
  width: 300,
  minWidth: 160,
  grow: true,
  hideable: false,
  compare: SORTED_ALREADY,
  // Lists show the first line, and the tooltip all of them.
  render: ({ id, title, documentId }) =>
    id === renamedId ? (
      <InlineEdit
        label="Name"
        value={title}
        required
        autoFocus
        onCommit={(next) => changeConcepts([id], 'Rename concept', { title: next })}
        onDone={onRenamed}
      />
    ) : (
      <>
        <PeekLink
          item={{ type: 'concept', id }}
          title={title}
          className={cn(CELL_TEXT, 'font-medium')}
        >
          {nameOf({ title })}
        </PeekLink>
        {documentId && (
          <FileText size={12} aria-label="Has a page" className="shrink-0 text-fg-faint" />
        )}
      </>
    ),
});

const columnOf = (fact: ConceptFact): DataTableColumn<Concept> => {
  const { name, label, width, align, text, render, isEmpty, edit, own } = fact;
  return {
    id: name,
    header: label,
    width,
    align,
    text,
    render,
    isEmpty,
    compare: SORTED_ALREADY,
    descendingFirst: DESCENDING_FIRST.includes(name),
    ...(edit && { edit: ({ id }, anchor) => edit(anchor, [id]) }),
    ...(own && { menuEntries: (anchor) => fieldMenu(own, anchor) }),
  };
};

export function ConceptTable({
  handle,
  view,
  concepts,
  context,
  selection,
  onSelectionChange,
  given,
  empty,
}: LayoutProps) {
  const { target } = usePeek();
  const facts = useFacts();
  const [renamedId, setRenamedId] = useState<Id | null>(null);

  const names = shownColumns(view);
  const columns = useMemo(
    () =>
      names.flatMap((name) => {
        if (name === TITLE) return [titleColumn(renamedId, () => setRenamedId(null))];
        // One that was deleted stays in the table view, and comes back with its field.
        const fact = facts.find((candidate) => candidate.name === name);
        return fact ? [columnOf(fact)] : [];
      }),
    [names, facts, renamedId],
  );
  const rows = useMemo(
    (): ArrangedRows<Concept> => ({
      items: concepts.map((row) => ({ kind: 'row', key: row.id, row })),
      orderedIds: concepts.map(({ id }) => id),
    }),
    [concepts],
  );
  const { sorting, columnWidths } = view.layout;
  const layout = useMemo(
    (): TableLayout => ({
      display: 'table',
      sorting: [...sorting],
      columnWidths: { ...columnWidths },
      // The columns are only those that are shown, and in their order.
      hiddenColumns: [],
      columnOrder: [],
      groupBy: null,
    }),
    [sorting, columnWidths],
  );

  const change = (patch: Partial<TableLayout>) => {
    const now = view.live.get();
    if (patch.sorting) view.change('Sort', { layout: { ...now.layout, sorting: patch.sorting } });
    if (patch.columnWidths) {
      view.change('Change width of column', {
        layout: { ...now.layout, columnWidths: patch.columnWidths },
      });
    }
    // Those that cannot be shown at the moment keep their place at the end.
    const others = names.filter((name) => !columns.some(({ id }) => id === name));
    if (patch.columnOrder) setColumns(view, 'Move column', [...patch.columnOrder, ...others]);
    const hidden = patch.hiddenColumns;
    if (hidden) {
      setColumns(
        view,
        'Hide column',
        names.filter((name) => !hidden.includes(name)),
      );
    }
  };

  return (
    <DataTable<Concept>
      ref={handle}
      label={view.name}
      rows={rows}
      columns={columns}
      layout={layout}
      onLayoutChange={change}
      scrollKey={view.id ?? ''}
      openId={target?.type === 'concept' ? target.id : null}
      onOpen={({ id }) => openConcept(id)}
      selection={selection}
      onSelectionChange={onSelectionChange}
      getMenu={(row, anchor) =>
        rowMenu(
          selection.has(row.id) ? concepts.filter(({ id }) => selection.has(id)) : [row],
          { anchor, facts, rename: () => setRenamedId(row.id) },
        )
      }
      onRowKey={(event, { id }, cell) => {
        if (completesSequence(event.nativeEvent)) return;
        const key = keyOf(event.nativeEvent);
        if (key === SHORTCUTS.tableRename.keys) {
          event.preventDefault();
          setRenamedId(id);
        }
        const fact = facts.find(({ name }) => name === KEYS[key]);
        if (!fact?.edit) return;
        event.preventDefault();
        fact.edit(cell(fact.name), [id]);
      }}
      empty={empty}
      headerEnd={
        <IconButton
          icon={Plus}
          size="sm"
          label="New field, or another column"
          onClick={({ currentTarget }) => openMoreColumns(view, facts, currentTarget)}
        />
      }
      footer={<NewRow view={view} context={context} given={given} />}
    />
  );
}
